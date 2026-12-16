-- Cambio propio de correo local: no fusiona ni modifica identidades Google.
ALTER TABLE identity.auditoria_perfil DROP CONSTRAINT auditoria_perfil_accion_check;
ALTER TABLE identity.auditoria_perfil ADD CONSTRAINT auditoria_perfil_accion_check
    CHECK (accion IN ('editar','password','foto','direccion','preferencias','sesiones','correo'));
CREATE TABLE identity.cambios_correo (
    id UUID PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    correo_anterior TEXT NOT NULL,
    correo_nuevo TEXT NOT NULL,
    codigo_hash TEXT NOT NULL,
    version_sesion BIGINT NOT NULL,
    intentos INT NOT NULL DEFAULT 0 CHECK(intentos BETWEEN 0 AND 5),
    consumido BOOLEAN NOT NULL DEFAULT false,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    expira_en TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_cambio_correo_usuario ON identity.cambios_correo(usuario_id,creado_en DESC);

CREATE FUNCTION identity.solicitar_cambio_correo(p_id UUID,p_nuevo TEXT,p_codigo TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v identity.usuarios%ROWTYPE; v_usuario BIGINT:=orders.usuario_actual();
BEGIN
    SELECT * INTO v FROM identity.usuarios WHERE id=v_usuario AND activo AND eliminado_en IS NULL FOR UPDATE;
    IF NOT FOUND OR v.rol='administrador' OR v.password_hash IS NULL
        OR EXISTS(SELECT 1 FROM identity.identidades_google WHERE usuario_id=v_usuario) THEN
        RAISE EXCEPTION 'El cambio de correo requiere una cuenta local sin vínculo Google.' USING ERRCODE='42501';
    END IF;
    p_nuevo:=lower(btrim(p_nuevo));
    IF p_id IS NULL OR p_codigo IS NULL OR p_codigo!~'^[0-9]{6}$'
        OR p_nuevo IS NULL OR length(p_nuevo)>254 OR p_nuevo!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR lower(v.email)=p_nuevo THEN
        RAISE EXCEPTION 'Escribe un correo nuevo y válido.';
    END IF;
    IF EXISTS(SELECT 1 FROM identity.usuarios WHERE lower(email)=p_nuevo AND eliminado_en IS NULL) THEN
        RAISE EXCEPTION 'Ese correo no está disponible.' USING ERRCODE='P0409';
    END IF;
    IF EXISTS(SELECT 1 FROM identity.cambios_correo WHERE usuario_id=v_usuario
        AND creado_en>clock_timestamp()-interval '60 seconds')
        OR (SELECT count(*) FROM identity.cambios_correo WHERE usuario_id=v_usuario
        AND creado_en>clock_timestamp()-interval '1 day')>=5 THEN
        RAISE EXCEPTION 'Espera 60 segundos entre envíos. Puedes solicitar hasta cinco cambios por día.';
    END IF;
    UPDATE identity.cambios_correo SET consumido=true WHERE usuario_id=v_usuario AND NOT consumido;
    INSERT INTO identity.cambios_correo(id,usuario_id,correo_anterior,correo_nuevo,codigo_hash,version_sesion,expira_en)
        VALUES(p_id,v_usuario,v.email,p_nuevo,encode(public.digest(p_codigo,'sha256'),'hex'),
            v.version_sesion,clock_timestamp()+interval '10 minutes');
END $$;

CREATE FUNCTION identity.confirmar_cambio_correo(p_id UUID,p_codigo TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
DECLARE v identity.usuarios%ROWTYPE; c identity.cambios_correo%ROWTYPE; v_usuario BIGINT:=orders.usuario_actual();
BEGIN
    SELECT * INTO v FROM identity.usuarios WHERE id=v_usuario AND activo AND eliminado_en IS NULL FOR UPDATE;
    IF NOT FOUND OR v.password_hash IS NULL OR v.rol='administrador'
        OR EXISTS(SELECT 1 FROM identity.identidades_google WHERE usuario_id=v_usuario) THEN RETURN false; END IF;
    SELECT * INTO c FROM identity.cambios_correo WHERE id=p_id AND usuario_id=v_usuario FOR UPDATE;
    IF NOT FOUND OR c.consumido OR c.expira_en<=clock_timestamp() OR c.intentos>=5
        OR c.version_sesion<>v.version_sesion OR c.correo_anterior<>v.email THEN RETURN false; END IF;
    UPDATE identity.cambios_correo SET intentos=intentos+1 WHERE id=p_id;
    IF p_codigo IS NULL OR encode(public.digest(p_codigo,'sha256'),'hex')<>c.codigo_hash THEN RETURN false; END IF;
    IF EXISTS(SELECT 1 FROM identity.usuarios WHERE lower(email)=c.correo_nuevo AND eliminado_en IS NULL) THEN
        UPDATE identity.cambios_correo SET consumido=true WHERE id=p_id;
        RETURN false;
    END IF;
    UPDATE identity.usuarios SET email=c.correo_nuevo WHERE id=v_usuario;
    UPDATE identity.cambios_correo SET consumido=true WHERE usuario_id=v_usuario;
    UPDATE identity.recuperaciones SET consumido=true WHERE usuario_id=v_usuario;
    INSERT INTO identity.auditoria_perfil(usuario_id,accion,antes,despues)
        VALUES(v_usuario,'correo',jsonb_build_object('email',c.correo_anterior),jsonb_build_object('email',c.correo_nuevo));
    PERFORM identity.cerrar_sesiones_propias();
    RETURN true;
END $$;
