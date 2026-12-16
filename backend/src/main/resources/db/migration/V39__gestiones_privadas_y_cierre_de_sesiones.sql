-- Demostración local: gestiones explícitas, sin reasignación ni borrado silencioso.
ALTER TABLE identity.auditoria_perfil DROP CONSTRAINT auditoria_perfil_accion_check;
ALTER TABLE identity.auditoria_perfil ADD CONSTRAINT auditoria_perfil_accion_check
    CHECK (accion IN ('editar','password','foto','direccion','preferencias','sesiones'));

CREATE FUNCTION identity.cerrar_sesiones_propias() RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_usuario BIGINT := orders.usuario_actual();
BEGIN
    PERFORM 1 FROM identity.usuarios
        WHERE id=v_usuario AND activo AND eliminado_en IS NULL FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La cuenta no está disponible.' USING ERRCODE='42501';
    END IF;
    UPDATE identity.usuarios SET version_sesion=version_sesion+1 WHERE id=v_usuario;
    UPDATE geo.sesiones_seguimiento SET cerrada_en=clock_timestamp()
        WHERE tecnico_id=v_usuario AND cerrada_en IS NULL;
    UPDATE geo.sesiones_gps_cliente SET cerrada_en=clock_timestamp()
        WHERE cliente_id=v_usuario AND cerrada_en IS NULL;
    DELETE FROM geo.ubicacion_actual WHERE tecnico_id=v_usuario AND orden_id IS NOT NULL;
    DELETE FROM geo.ubicacion_cliente_actual g USING geo.sesiones_gps_cliente s
        WHERE g.sesion_id=s.id AND s.cliente_id=v_usuario;
    DELETE FROM identity.tickets_seguimiento WHERE usuario_id=v_usuario;
    INSERT INTO identity.auditoria_perfil(usuario_id,accion,antes,despues)
        VALUES(v_usuario,'sesiones','{}','{}');
END $$;

CREATE TABLE admin_svc.gestiones (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    clave UUID NOT NULL,
    tipo TEXT NOT NULL CHECK(tipo IN ('ayuda','identidad','desactivacion','datos_personales',
        'relevo','reincidencia','contacto','repuesto','comentario','error_valoracion')),
    orden_id BIGINT REFERENCES orders.ordenes_servicio(id),
    calificacion_id BIGINT REFERENCES reputation.calificaciones(id),
    motivo TEXT NOT NULL CHECK(length(btrim(motivo)) BETWEEN 10 AND 2000),
    huella JSONB NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','en_revision','resuelta','rechazada')),
    revision BIGINT NOT NULL DEFAULT 0,
    respuesta TEXT,
    orden_vinculada BIGINT REFERENCES orders.ordenes_servicio(id),
    administrador_id BIGINT REFERENCES identity.usuarios(id),
    creada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    revisada_en TIMESTAMPTZ,
    UNIQUE(usuario_id,clave),
    CHECK(estado='pendiente' OR (length(btrim(respuesta)) BETWEEN 10 AND 2000 AND administrador_id IS NOT NULL)),
    CHECK(orden_vinculada IS NULL OR orden_vinculada<>orden_id)
);
CREATE UNIQUE INDEX uq_gestion_pendiente ON admin_svc.gestiones
    (usuario_id,tipo,coalesce(orden_id,0)) WHERE estado IN ('pendiente','en_revision');
CREATE INDEX idx_gestiones_usuario ON admin_svc.gestiones(usuario_id,id DESC);
CREATE INDEX idx_gestiones_cola ON admin_svc.gestiones(estado,id);
CREATE TABLE admin_svc.eventos_gestion (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    gestion_id BIGINT NOT NULL REFERENCES admin_svc.gestiones(id),
    actor_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    estado TEXT NOT NULL,
    respuesta TEXT NOT NULL,
    orden_vinculada BIGINT REFERENCES orders.ordenes_servicio(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE FUNCTION admin_svc.crear_gestion(p_clave UUID,p_tipo TEXT,p_orden BIGINT,p_motivo TEXT)
RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE
    v_usuario BIGINT := orders.usuario_actual();
    v_rol identity.rol_usuario;
    v_orden orders.ordenes_servicio%ROWTYPE;
    v_previa admin_svc.gestiones%ROWTYPE;
    v_huella JSONB := jsonb_build_object('tipo',p_tipo,'orden',p_orden,'motivo',btrim(p_motivo));
    v_calificacion BIGINT;
    v_id BIGINT;
BEGIN
    -- Serializa clave, cuota y solicitud pendiente de la misma cuenta.
    SELECT rol INTO v_rol FROM identity.usuarios
        WHERE id=v_usuario AND activo AND eliminado_en IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La cuenta no está disponible.' USING ERRCODE='42501'; END IF;
    SELECT * INTO v_previa FROM admin_svc.gestiones WHERE usuario_id=v_usuario AND clave=p_clave;
    IF FOUND THEN
        IF v_previa.huella IS DISTINCT FROM v_huella THEN
            RAISE EXCEPTION 'La clave pertenece a otra gestión. Conserva el envío original.' USING ERRCODE='P0409';
        END IF;
        RETURN v_previa.id;
    END IF;
    IF p_clave IS NULL OR p_tipo IS NULL OR p_tipo NOT IN ('ayuda','identidad','desactivacion','datos_personales',
        'relevo','reincidencia','contacto','repuesto','comentario','error_valoracion')
        OR p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 2000 THEN
        RAISE EXCEPTION 'Selecciona el tipo y describe la gestión con entre 10 y 2000 caracteres.';
    END IF;
    IF p_tipo IN ('relevo','reincidencia','contacto','repuesto','comentario','error_valoracion') AND p_orden IS NULL THEN
        RAISE EXCEPTION 'Esta gestión requiere una orden propia.';
    END IF;
    IF p_orden IS NOT NULL THEN
        SELECT * INTO v_orden FROM orders.ordenes_servicio WHERE id=p_orden
            AND (v_usuario IN (cliente_id,tecnico_id) OR (v_rol='administrador' AND p_tipo IN ('contacto','repuesto')))
            FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'La orden no está disponible.' USING ERRCODE='P0404'; END IF;
    END IF;
    IF p_tipo='identidad' AND (v_rol<>'tecnico' OR NOT EXISTS(
        SELECT 1 FROM identity.perfiles_tecnico WHERE usuario_id=v_usuario AND estado_validacion='aprobado')) THEN
        RAISE EXCEPTION 'La corrección documental corresponde al técnico aprobado.';
    END IF;
    IF p_tipo IN ('identidad','desactivacion','datos_personales') AND p_orden IS NOT NULL THEN
        RAISE EXCEPTION 'Esta solicitud corresponde a tu cuenta, no a una orden.';
    END IF;
    IF p_tipo='relevo' AND (v_rol<>'tecnico' OR v_orden.tecnico_id IS DISTINCT FROM v_usuario
        OR v_orden.estado IN ('finalizado','cancelado') OR EXISTS(
            SELECT 1 FROM orders.entregas WHERE orden_id=p_orden)) THEN
        RAISE EXCEPTION 'Solicita relevo antes de entregar el trabajo y solo en tu servicio activo.';
    END IF;
    IF p_tipo='reincidencia' AND (v_rol<>'cliente' OR v_orden.estado<>'finalizado') THEN
        RAISE EXCEPTION 'Puedes reportar una reincidencia de tu servicio finalizado.';
    END IF;
    IF p_tipo IN ('contacto','repuesto') AND (v_rol NOT IN ('tecnico','administrador')
        OR v_orden.estado IN ('finalizado','cancelado')) THEN
        RAISE EXCEPTION 'El seguimiento de contacto y repuesto requiere una atención abierta.';
    END IF;
    IF p_tipo IN ('comentario','error_valoracion') THEN
        SELECT id INTO v_calificacion FROM reputation.calificaciones
            WHERE orden_id=p_orden AND CASE WHEN p_tipo='comentario' THEN calificado_id ELSE calificador_id END=v_usuario;
        IF NOT FOUND THEN RAISE EXCEPTION 'La valoración no está disponible.' USING ERRCODE='P0404'; END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM admin_svc.gestiones WHERE usuario_id=v_usuario AND tipo=p_tipo
        AND orden_id IS NOT DISTINCT FROM p_orden AND estado IN ('pendiente','en_revision')) THEN
        RAISE EXCEPTION 'Ya tienes una gestión pendiente de este tipo. Consulta su seguimiento.' USING ERRCODE='P0409';
    END IF;
    IF (SELECT count(*) FROM admin_svc.gestiones WHERE usuario_id=v_usuario
        AND creada_en>clock_timestamp()-interval '1 day')>=30 THEN
        RAISE EXCEPTION 'Alcanzaste el límite de 30 gestiones por día.';
    END IF;
    INSERT INTO admin_svc.gestiones(usuario_id,clave,tipo,orden_id,calificacion_id,motivo,huella)
        VALUES(v_usuario,p_clave,p_tipo,p_orden,v_calificacion,btrim(p_motivo),v_huella) RETURNING id INTO v_id;
    INSERT INTO admin_svc.eventos_gestion(gestion_id,actor_id,estado,respuesta)
        VALUES(v_id,v_usuario,'pendiente',btrim(p_motivo));
    INSERT INTO notification.notificaciones(usuario_id,orden_id,tipo,mensaje)
        SELECT id,p_orden,'sistema','Nueva gestión interna #'||v_id||'. Revisa Gestiones en coordinación.'
        FROM identity.usuarios WHERE rol='administrador' AND activo AND eliminado_en IS NULL AND id<>v_usuario;
    RETURN v_id;
END $$;

CREATE FUNCTION admin_svc.responder_gestion(p_id BIGINT,p_revision BIGINT,p_estado TEXT,p_respuesta TEXT,p_vinculada BIGINT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_admin BIGINT := orders.usuario_actual();
    v admin_svc.gestiones%ROWTYPE;
    v_cliente BIGINT;
BEGIN
    PERFORM 1 FROM identity.usuarios WHERE id=v_admin AND rol='administrador' AND activo
        AND eliminado_en IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Solo coordinación puede responder.' USING ERRCODE='42501'; END IF;
    SELECT * INTO v FROM admin_svc.gestiones WHERE id=p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La gestión no está disponible.' USING ERRCODE='P0404'; END IF;
    IF v.revision IS DISTINCT FROM p_revision THEN
        RAISE EXCEPTION 'La gestión cambió. Actualiza antes de responder.' USING ERRCODE='P0409';
    END IF;
    IF v.estado IN ('resuelta','rechazada') OR p_estado IS NULL OR p_estado NOT IN ('en_revision','resuelta','rechazada')
        OR p_respuesta IS NULL OR length(btrim(p_respuesta)) NOT BETWEEN 10 AND 2000 THEN
        RAISE EXCEPTION 'Selecciona una respuesta válida para una gestión pendiente.';
    END IF;
    IF p_vinculada IS NOT NULL THEN
        IF v.tipo NOT IN ('relevo','reincidencia') OR p_vinculada=v.orden_id THEN
            RAISE EXCEPTION 'Solo un relevo o reincidencia puede vincular otra solicitud.';
        END IF;
        SELECT cliente_id INTO v_cliente FROM orders.ordenes_servicio WHERE id=v.orden_id
            AND estado IN ('finalizado','cancelado') FOR SHARE;
        IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM orders.ordenes_servicio WHERE id=p_vinculada AND cliente_id=v_cliente) THEN
            RAISE EXCEPTION 'Vincula una solicitud del mismo cliente después de resolver la orden anterior.';
        END IF;
    END IF;
    UPDATE admin_svc.gestiones SET estado=p_estado,respuesta=btrim(p_respuesta),orden_vinculada=p_vinculada,
        administrador_id=v_admin,revisada_en=clock_timestamp(),revision=revision+1 WHERE id=p_id;
    INSERT INTO admin_svc.eventos_gestion(gestion_id,actor_id,estado,respuesta,orden_vinculada)
        VALUES(p_id,v_admin,p_estado,btrim(p_respuesta),p_vinculada);
    INSERT INTO notification.notificaciones(usuario_id,orden_id,tipo,mensaje)
        VALUES(v.usuario_id,v.orden_id,'sistema','Coordinación respondió a tu gestión #'||p_id||'. Consulta Ayuda y gestiones.');
    -- Responder no cambia identidad, cuenta, estrellas, importe ni responsable.
END $$;
