CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE orders.configuracion_operativa (
    id INT PRIMARY KEY CHECK(id=1),
    margen_minutos INT NOT NULL DEFAULT 15 CHECK(margen_minutos BETWEEN 0 AND 120),
    duracion_inmediata_minutos INT NOT NULL DEFAULT 90 CHECK(duracion_inmediata_minutos BETWEEN 15 AND 480)
);
INSERT INTO orders.configuracion_operativa(id) VALUES(1);
CREATE TABLE orders.horarios_tecnico (
    tecnico_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    dia INT NOT NULL CHECK(dia BETWEEN 1 AND 7),
    desde TIME NOT NULL,
    hasta TIME NOT NULL,
    PRIMARY KEY(tecnico_id,dia),
    CHECK(desde<hasta)
);
-- Sin horarios inventados: coordinación debe registrar los días de trabajo.
CREATE TABLE orders.visitas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    tecnico_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    revision BIGINT NOT NULL DEFAULT 0,
    tipo TEXT NOT NULL CHECK(tipo IN ('inicial','continuacion','correccion')),
    estado TEXT NOT NULL CHECK(estado IN ('propuesta','programada','en_camino','en_atencion','terminada','cancelada','vencida')),
    inicio_previsto TIMESTAMPTZ,
    fin_previsto TIMESTAMPTZ,
    reserva TSTZRANGE,
    vence_en TIMESTAMPTZ,
    trayecto_en TIMESTAMPTZ,
    llegada_en TIMESTAMPTZ,
    terminada_en TIMESTAMPTZ,
    motivo TEXT NOT NULL,
    resultado TEXT,
    creada_por BIGINT REFERENCES identity.usuarios(id),
    creada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    origen TEXT NOT NULL DEFAULT 'registrada' CHECK(origen IN ('registrada','anterior_sin_tiempos')),
    CHECK((inicio_previsto IS NULL AND fin_previsto IS NULL AND reserva IS NULL)
      OR (inicio_previsto IS NOT NULL AND fin_previsto>inicio_previsto AND reserva IS NOT NULL)),
    EXCLUDE USING gist(tecnico_id WITH =, reserva WITH &&)
      WHERE(estado IN ('propuesta','programada','en_camino','en_atencion'))
);
CREATE UNIQUE INDEX uq_visita_activa_tecnico ON orders.visitas(tecnico_id) WHERE estado IN ('en_camino','en_atencion');
CREATE UNIQUE INDEX uq_visita_pendiente_orden ON orders.visitas(orden_id) WHERE estado IN ('propuesta','programada','en_camino','en_atencion');
CREATE INDEX idx_visitas_orden ON orders.visitas(orden_id,id);
CREATE INDEX idx_visitas_agenda ON orders.visitas(inicio_previsto,tecnico_id);
INSERT INTO orders.visitas(orden_id,tecnico_id,tipo,estado,motivo,origen)
SELECT o.id,o.tecnico_id,'inicial',CASE WHEN o.estado='en_camino' THEN 'en_camino' ELSE 'en_atencion' END,
    'Atención existente al incorporar la agenda; no hay tiempos de visita registrados.','anterior_sin_tiempos'
FROM orders.ordenes_servicio o JOIN orders.atenciones a ON a.orden_id=o.id
WHERE o.tecnico_id IS NOT NULL AND o.estado IN ('en_camino','en_diagnostico','en_reparacion')
    AND a.pausa_motivo IS NULL AND a.entregado_en IS NULL;

CREATE OR REPLACE FUNCTION orders.tecnico_sin_ocupacion(p_tecnico BIGINT) RETURNS BOOLEAN AS $$
    SELECT NOT EXISTS(SELECT 1 FROM orders.visitas WHERE tecnico_id=p_tecnico AND estado IN ('en_camino','en_atencion'))
      AND NOT EXISTS(SELECT 1 FROM orders.visitas v CROSS JOIN orders.configuracion_operativa c
        WHERE v.tecnico_id=p_tecnico AND v.estado IN ('propuesta','programada') AND c.id=1
        AND v.reserva && tstzrange(clock_timestamp(),clock_timestamp()+make_interval(mins=>c.duracion_inmediata_minutos),'[)'));
$$ LANGUAGE sql VOLATILE;

CREATE FUNCTION orders.actualizar_ocupacion(p_tecnico BIGINT) RETURNS VOID AS $$
BEGIN
    UPDATE identity.perfiles_tecnico SET disponibilidad=CASE
      WHEN EXISTS(SELECT 1 FROM orders.visitas WHERE tecnico_id=p_tecnico AND estado IN ('en_camino','en_atencion'))
        THEN 'ocupado'::identity.estado_disponibilidad
      WHEN disponibilidad='ocupado' THEN 'disponible'::identity.estado_disponibilidad ELSE disponibilidad END
    WHERE usuario_id=p_tecnico;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION orders.aceptar_oferta(p_oferta_id BIGINT,p_tecnico_id BIGINT) RETURNS BOOLEAN AS $$
DECLARE v_o orders.ordenes_servicio; v_f orders.ofertas_orden; v_orden BIGINT;
BEGIN
    IF orders.usuario_actual() IS DISTINCT FROM p_tecnico_id THEN
      RAISE EXCEPTION 'Solo puedes aceptar tus propias ofertas.' USING ERRCODE='42501'; END IF;
    PERFORM identity.tecnico_operativo();
    SELECT orden_id INTO v_orden FROM orders.ofertas_orden WHERE id=p_oferta_id AND tecnico_id=p_tecnico_id;
    IF NOT FOUND THEN RETURN FALSE; END IF;
    SELECT * INTO v_o FROM orders.ordenes_servicio WHERE id=v_orden FOR UPDATE;
    SELECT * INTO v_f FROM orders.ofertas_orden WHERE id=p_oferta_id FOR UPDATE;
    IF v_o.tecnico_id=p_tecnico_id AND v_f.estado='aceptada' THEN RETURN TRUE; END IF;
    IF v_o.estado<>'solicitado' OR v_o.tecnico_id IS NOT NULL OR v_f.estado<>'enviada' OR v_f.expira_en<=clock_timestamp()
      OR NOT orders.tecnico_sin_ocupacion(p_tecnico_id)
      OR EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=v_orden AND estado IN ('propuesta','programada'))
      OR NOT EXISTS(SELECT 1 FROM identity.perfiles_tecnico WHERE usuario_id=p_tecnico_id AND disponibilidad='disponible')
      OR NOT EXISTS(SELECT 1 FROM identity.usuarios WHERE id=v_o.cliente_id AND activo AND eliminado_en IS NULL)
      OR NOT EXISTS(SELECT 1 FROM orders.categorias_servicio WHERE id=v_o.categoria_id AND activa)
      OR NOT EXISTS(SELECT 1 FROM identity.tecnico_especialidades WHERE tecnico_id=p_tecnico_id AND categoria_id=v_o.categoria_id)
      OR NOT EXISTS(SELECT 1 FROM geo.zonas_cobertura WHERE tecnico_id=p_tecnico_id AND activo
        AND ST_Covers(poligono::geometry,v_o.ubicacion_cliente::geometry))
      OR EXISTS(SELECT 1 FROM orders.busquedas_servicio WHERE orden_id=v_orden AND (estado<>'buscando' OR hasta<=clock_timestamp()))
      THEN RETURN FALSE; END IF;
    UPDATE orders.ordenes_servicio SET tecnico_id=p_tecnico_id,estado='en_camino' WHERE id=v_orden;
    INSERT INTO orders.visitas(orden_id,tecnico_id,tipo,estado,trayecto_en,motivo,creada_por)
      VALUES(v_orden,p_tecnico_id,'inicial','en_camino',clock_timestamp(),'Atención inmediata aceptada.',p_tecnico_id);
    UPDATE orders.ofertas_orden SET estado='aceptada',respondida_en=clock_timestamp() WHERE id=p_oferta_id;
    UPDATE orders.ofertas_orden SET estado='cerrada',respondida_en=clock_timestamp()
      WHERE estado='enviada' AND (orden_id=v_orden OR tecnico_id=p_tecnico_id) AND id<>p_oferta_id;
    PERFORM orders.actualizar_ocupacion(p_tecnico_id);
    PERFORM orders.registrar_evento_atencion(v_orden,'asignacion','Un técnico de la empresa aceptó la atención inmediata.');
    RETURN TRUE;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION orders.cambiar_disponibilidad(p_disponible BOOLEAN) RETURNS TEXT AS $$
DECLARE v_id BIGINT:=identity.tecnico_operativo(); v_estado identity.estado_disponibilidad; v_antes identity.estado_disponibilidad;
BEGIN
    IF p_disponible IS NULL THEN RAISE EXCEPTION 'Selecciona tu disponibilidad.'; END IF;
    IF EXISTS(SELECT 1 FROM orders.visitas WHERE tecnico_id=v_id AND estado IN ('en_camino','en_atencion')) THEN
      RAISE EXCEPTION 'Termina o pausa tu visita activa antes de cambiar la disponibilidad.' USING ERRCODE='P0409'; END IF;
    IF p_disponible AND (NOT EXISTS(SELECT 1 FROM identity.tecnico_especialidades WHERE tecnico_id=v_id)
      OR NOT EXISTS(SELECT 1 FROM geo.zonas_cobertura WHERE tecnico_id=v_id AND activo)) THEN
      RAISE EXCEPTION 'Registra especialidades y cobertura antes de estar disponible.'; END IF;
    SELECT disponibilidad INTO v_antes FROM identity.perfiles_tecnico WHERE usuario_id=v_id;
    v_estado:=CASE WHEN p_disponible THEN 'disponible' ELSE 'fuera_servicio' END;
    UPDATE identity.perfiles_tecnico SET disponibilidad=v_estado WHERE usuario_id=v_id;
    IF v_antes IS DISTINCT FROM v_estado THEN
      INSERT INTO identity.auditoria_disponibilidad(tecnico_id,antes,despues) VALUES(v_id,v_antes,v_estado); END IF;
    RETURN v_estado::text;
END $$ LANGUAGE plpgsql;

-- Las acciones existentes comparten el mismo bloqueo de perfil y orden.
ALTER FUNCTION orders.gestionar_incidencia(BIGINT,BIGINT,TEXT,TEXT,TIMESTAMPTZ) RENAME TO gestionar_incidencia_base_v26;
CREATE FUNCTION orders.gestionar_incidencia(p_orden BIGINT,p_revision BIGINT,p_accion TEXT,p_motivo TEXT,p_fecha TIMESTAMPTZ)
RETURNS VOID AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision);
BEGIN
    IF p_accion='reanudar' THEN
      IF NOT orders.tecnico_sin_ocupacion(v_o.tecnico_id) OR EXISTS(SELECT 1 FROM orders.visitas
        WHERE orden_id=p_orden AND estado IN ('propuesta','programada')) THEN
        RAISE EXCEPTION 'Tienes una visita activa o un compromiso próximo. Revisa la agenda antes de reanudar.' USING ERRCODE='P0409'; END IF;
    END IF;
    PERFORM orders.gestionar_incidencia_base_v26(p_orden,p_revision,p_accion,p_motivo,p_fecha);
    IF p_accion='pausar' THEN
      UPDATE orders.visitas SET estado='terminada',terminada_en=clock_timestamp(),resultado='pausa',revision=revision+1
        WHERE orden_id=p_orden AND estado IN ('en_camino','en_atencion');
    ELSIF p_accion='reanudar' THEN
      INSERT INTO orders.visitas(orden_id,tecnico_id,tipo,estado,llegada_en,trayecto_en,motivo,creada_por)
      VALUES(p_orden,v_o.tecnico_id,'continuacion',CASE WHEN v_o.estado='en_camino' THEN 'en_camino' ELSE 'en_atencion' END,
        CASE WHEN v_o.estado<>'en_camino' THEN clock_timestamp() END,
        CASE WHEN v_o.estado='en_camino' THEN clock_timestamp() END,btrim(p_motivo),orders.usuario_actual());
    END IF;
    PERFORM orders.actualizar_ocupacion(v_o.tecnico_id);
END $$ LANGUAGE plpgsql;

CREATE FUNCTION orders.sincronizar_visita_atencion() RETURNS TRIGGER AS $$
DECLARE v_t BIGINT;
BEGIN
    SELECT tecnico_id INTO v_t FROM orders.ordenes_servicio WHERE id=NEW.orden_id;
    IF NEW.llegada_verificada_en IS DISTINCT FROM OLD.llegada_verificada_en THEN
      UPDATE orders.visitas SET estado='en_atencion',llegada_en=clock_timestamp(),revision=revision+1
        WHERE orden_id=NEW.orden_id AND estado='en_camino'; END IF;
    IF NEW.entregado_en IS NOT NULL AND OLD.entregado_en IS NULL THEN
      UPDATE orders.visitas SET estado='terminada',terminada_en=clock_timestamp(),resultado='entrega',revision=revision+1
        WHERE orden_id=NEW.orden_id AND estado IN ('en_camino','en_atencion');
      PERFORM orders.actualizar_ocupacion(v_t); END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_visita_atencion AFTER UPDATE ON orders.atenciones
FOR EACH ROW EXECUTE FUNCTION orders.sincronizar_visita_atencion();
CREATE FUNCTION orders.cerrar_visitas_orden() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.estado IN ('finalizado','cancelado') THEN
      UPDATE orders.visitas SET estado=CASE WHEN estado IN ('propuesta','programada') THEN 'cancelada' ELSE 'terminada' END,
        terminada_en=clock_timestamp(),resultado=NEW.estado::text,revision=revision+1
        WHERE orden_id=NEW.id AND estado IN ('propuesta','programada','en_camino','en_atencion');
      PERFORM orders.actualizar_ocupacion(NEW.tecnico_id);
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
-- Después de los efectos históricos, recalcular ocupación sin liberar otra visita.
CREATE TRIGGER zz_visitas_orden AFTER UPDATE OF estado ON orders.ordenes_servicio
FOR EACH ROW EXECUTE FUNCTION orders.cerrar_visitas_orden();

CREATE FUNCTION orders.exigir_coordinacion() RETURNS VOID AS $$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM identity.usuarios WHERE id=orders.usuario_actual() AND rol='administrador' AND activo AND eliminado_en IS NULL) THEN
      RAISE EXCEPTION 'Solo coordinación puede realizar esta acción.' USING ERRCODE='42501'; END IF;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION orders.guardar_horario(p_tecnico BIGINT,p_dia INT,p_desde TIME,p_hasta TIME) RETURNS VOID AS $$
BEGIN
    PERFORM orders.exigir_coordinacion();
    PERFORM 1 FROM identity.perfiles_tecnico WHERE usuario_id=p_tecnico FOR UPDATE;
    IF NOT FOUND OR p_dia NOT BETWEEN 1 AND 7 OR p_desde IS NULL OR p_hasta IS NULL OR p_desde>=p_hasta THEN
      RAISE EXCEPTION 'Selecciona un técnico, día y horario válidos.'; END IF;
    IF EXISTS(SELECT 1 FROM orders.visitas WHERE tecnico_id=p_tecnico AND estado IN ('propuesta','programada')
      AND extract(isodow FROM inicio_previsto AT TIME ZONE 'America/La_Paz')=p_dia
      AND ((inicio_previsto AT TIME ZONE 'America/La_Paz')::time<p_desde
        OR (fin_previsto AT TIME ZONE 'America/La_Paz')::time>p_hasta)) THEN
      RAISE EXCEPTION 'El horario dejaría visitas confirmadas fuera de jornada. Reprográmalas primero.' USING ERRCODE='P0409'; END IF;
    INSERT INTO orders.horarios_tecnico VALUES(p_tecnico,p_dia,p_desde,p_hasta)
      ON CONFLICT(tecnico_id,dia) DO UPDATE SET desde=EXCLUDED.desde,hasta=EXCLUDED.hasta;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION orders.proponer_visita(p_orden BIGINT,p_tecnico BIGINT,p_revision BIGINT,p_inicio TIMESTAMPTZ,p_fin TIMESTAMPTZ,p_motivo TEXT)
RETURNS BIGINT AS $$
DECLARE v_o orders.ordenes_servicio; v_id BIGINT; v_margen INT;
BEGIN
    PERFORM orders.exigir_coordinacion();
    PERFORM 1 FROM identity.perfiles_tecnico p JOIN identity.usuarios u ON u.id=p.usuario_id
      WHERE p.usuario_id=p_tecnico AND u.activo AND u.eliminado_en IS NULL AND p.estado_validacion='aprobado'
      AND p.disponibilidad<>'fuera_servicio' FOR UPDATE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'El técnico no está habilitado para la agenda.' USING ERRCODE='P0409'; END IF;
    v_o:=orders.bloquear_atencion(p_orden,p_revision);
    IF v_o.estado IN ('finalizado','cancelado') OR (v_o.tecnico_id IS NOT NULL AND v_o.tecnico_id<>p_tecnico)
      OR EXISTS(SELECT 1 FROM orders.atenciones WHERE orden_id=p_orden AND entregado_en IS NOT NULL) THEN
      RAISE EXCEPTION 'La orden no admite otra visita o tiene otro técnico responsable.' USING ERRCODE='P0409'; END IF;
    IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 OR p_inicio IS NULL OR p_fin IS NULL
      OR p_inicio<=clock_timestamp() OR p_inicio>clock_timestamp()+interval '90 days'
      OR p_fin-p_inicio NOT BETWEEN interval '15 minutes' AND interval '8 hours'
      OR (p_inicio AT TIME ZONE 'America/La_Paz')::date<>(p_fin AT TIME ZONE 'America/La_Paz')::date THEN
      RAISE EXCEPTION 'Indica motivo y una visita futura de 15 minutos a 8 horas, dentro de los próximos 90 días.'; END IF;
    IF NOT EXISTS(SELECT 1 FROM identity.usuarios WHERE id=v_o.cliente_id AND activo AND eliminado_en IS NULL)
      OR NOT EXISTS(SELECT 1 FROM identity.tecnico_especialidades WHERE tecnico_id=p_tecnico AND categoria_id=v_o.categoria_id)
      OR NOT EXISTS(SELECT 1 FROM geo.zonas_cobertura WHERE tecnico_id=p_tecnico AND activo
        AND ST_Covers(poligono::geometry,v_o.ubicacion_cliente::geometry)) THEN
      RAISE EXCEPTION 'El técnico no es compatible con la especialidad o cobertura.' USING ERRCODE='P0409'; END IF;
    IF NOT EXISTS(SELECT 1 FROM orders.horarios_tecnico WHERE tecnico_id=p_tecnico
      AND dia=extract(isodow FROM p_inicio AT TIME ZONE 'America/La_Paz')
      AND desde<=(p_inicio AT TIME ZONE 'America/La_Paz')::time AND hasta>=(p_fin AT TIME ZONE 'America/La_Paz')::time) THEN
      RAISE EXCEPTION 'La visita está fuera del horario laboral registrado.' USING ERRCODE='P0409'; END IF;
    SELECT margen_minutos INTO v_margen FROM orders.configuracion_operativa WHERE id=1;
    INSERT INTO orders.visitas(orden_id,tecnico_id,tipo,estado,inicio_previsto,fin_previsto,reserva,vence_en,motivo,creada_por)
    VALUES(p_orden,p_tecnico,CASE WHEN v_o.tecnico_id IS NULL THEN 'inicial' ELSE 'continuacion' END,'propuesta',
      p_inicio,p_fin,tstzrange(p_inicio,p_fin+make_interval(mins=>v_margen),'[)'),
      least(p_inicio,clock_timestamp()+interval '30 minutes'),btrim(p_motivo),orders.usuario_actual()) RETURNING id INTO v_id;
    UPDATE orders.ofertas_orden SET estado='cerrada',respondida_en=clock_timestamp() WHERE orden_id=p_orden AND estado='enviada';
    PERFORM orders.registrar_evento_atencion(p_orden,'visita_propuesta',p_motivo);
    INSERT INTO notification.notificaciones(usuario_id,orden_id,tipo,mensaje)
      VALUES(p_tecnico,p_orden,'cambio_estado','Coordinación propuso una visita. Revisa tu agenda para confirmarla.');
    RETURN v_id;
EXCEPTION WHEN exclusion_violation OR unique_violation THEN
    RAISE EXCEPTION 'El horario se cruza con otra reserva o la orden ya tiene una visita pendiente.' USING ERRCODE='P0409';
END $$ LANGUAGE plpgsql;

CREATE FUNCTION orders.gestionar_visita(p_visita BIGINT,p_revision BIGINT,p_accion TEXT,p_motivo TEXT) RETURNS VOID AS $$
DECLARE v_v orders.visitas; v_o orders.ordenes_servicio; v_actor BIGINT:=orders.usuario_actual(); v_admin BOOLEAN;
BEGIN
    SELECT * INTO v_v FROM orders.visitas WHERE id=p_visita;
    IF NOT FOUND THEN RAISE EXCEPTION 'La visita no está disponible.' USING ERRCODE='P0424'; END IF;
    SELECT EXISTS(SELECT 1 FROM identity.usuarios WHERE id=v_actor AND rol='administrador' AND activo AND eliminado_en IS NULL) INTO v_admin;
    IF NOT v_admin AND v_actor<>v_v.tecnico_id THEN RAISE EXCEPTION 'No puedes gestionar esta visita.' USING ERRCODE='42501'; END IF;
    PERFORM 1 FROM identity.perfiles_tecnico WHERE usuario_id=v_v.tecnico_id FOR UPDATE;
    -- Una propuesta inicial aún no asigna la orden: autorizar por destinatario y validar al aceptar.
    SELECT * INTO v_o FROM orders.ordenes_servicio WHERE id=v_v.orden_id FOR UPDATE;
    SELECT * INTO v_v FROM orders.visitas WHERE id=p_visita FOR UPDATE;
    IF p_revision IS NULL OR p_revision<>v_v.revision OR v_o.estado IN ('finalizado','cancelado') THEN
      RAISE EXCEPTION 'La visita cambió o la orden está cerrada. Actualiza la agenda.' USING ERRCODE='P0409'; END IF;
    IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Escribe un motivo de entre 10 y 1000 caracteres.'; END IF;
    IF p_accion='aceptar' AND v_v.estado='propuesta' AND v_actor=v_v.tecnico_id AND v_v.vence_en>clock_timestamp() THEN
      PERFORM identity.tecnico_operativo();
      IF (v_o.tecnico_id IS NOT NULL AND v_o.tecnico_id<>v_actor)
        OR NOT EXISTS(SELECT 1 FROM identity.perfiles_tecnico WHERE usuario_id=v_actor AND disponibilidad<>'fuera_servicio')
        OR NOT EXISTS(SELECT 1 FROM identity.usuarios WHERE id=v_o.cliente_id AND activo AND eliminado_en IS NULL)
        OR NOT EXISTS(SELECT 1 FROM identity.tecnico_especialidades WHERE tecnico_id=v_actor AND categoria_id=v_o.categoria_id)
        OR NOT EXISTS(SELECT 1 FROM geo.zonas_cobertura WHERE tecnico_id=v_actor AND activo AND ST_Covers(poligono::geometry,v_o.ubicacion_cliente::geometry))
        THEN RAISE EXCEPTION 'La compatibilidad o disponibilidad cambió.' USING ERRCODE='P0409'; END IF;
      UPDATE orders.visitas SET estado='programada',revision=revision+1 WHERE id=p_visita;
      IF v_o.tecnico_id IS NULL THEN UPDATE orders.ordenes_servicio SET tecnico_id=v_actor WHERE id=v_o.id; END IF;
    ELSIF p_accion='iniciar' AND v_v.estado='programada' AND v_actor=v_v.tecnico_id THEN
      PERFORM identity.tecnico_operativo();
      IF v_o.tecnico_id<>v_actor OR clock_timestamp()<v_v.inicio_previsto-interval '30 minutes'
        OR clock_timestamp()>=v_v.fin_previsto OR EXISTS(SELECT 1 FROM orders.visitas
          WHERE tecnico_id=v_actor AND estado IN ('en_camino','en_atencion')) THEN
        RAISE EXCEPTION 'No puedes iniciar: revisa horario, responsable y visita activa.' USING ERRCODE='P0409'; END IF;
      UPDATE orders.visitas SET estado='en_camino',trayecto_en=clock_timestamp(),revision=revision+1 WHERE id=p_visita;
      UPDATE orders.atenciones SET pausa_motivo=NULL,reanudar_en=NULL,llegada_verificada_en=NULL,
        codigo_hash=NULL,codigo_expira=NULL WHERE orden_id=v_o.id;
      IF v_o.estado='solicitado' THEN UPDATE orders.ordenes_servicio SET estado='en_camino' WHERE id=v_o.id; END IF;
      PERFORM orders.actualizar_ocupacion(v_actor);
    ELSIF p_accion IN ('rechazar','cancelar') AND v_v.estado IN ('propuesta','programada')
      AND (v_admin OR (v_actor=v_v.tecnico_id AND p_accion='rechazar' AND v_v.estado='propuesta')) THEN
      UPDATE orders.visitas SET estado='cancelada',resultado=p_accion,revision=revision+1 WHERE id=p_visita;
    ELSE RAISE EXCEPTION 'La acción no corresponde a esta visita.' USING ERRCODE='P0409'; END IF;
    PERFORM orders.registrar_evento_atencion(v_o.id,'visita_'||p_accion,p_motivo);
END $$ LANGUAGE plpgsql;

ALTER FUNCTION admin_svc.resolver_atencion(BIGINT,BIGINT,TEXT,TEXT,TIMESTAMPTZ) RENAME TO resolver_atencion_base_v26;
CREATE FUNCTION admin_svc.resolver_atencion(p_orden BIGINT,p_revision BIGINT,p_accion TEXT,p_motivo TEXT,p_fecha TIMESTAMPTZ)
RETURNS VOID AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision);
BEGIN
    PERFORM admin_svc.resolver_atencion_base_v26(p_orden,p_revision,p_accion,p_motivo,p_fecha);
    IF p_accion='reprogramar' THEN
      UPDATE orders.visitas SET estado=CASE WHEN estado IN ('propuesta','programada') THEN 'cancelada' ELSE 'terminada' END,
        terminada_en=clock_timestamp(),resultado='reprogramacion',revision=revision+1
        WHERE orden_id=p_orden AND estado IN ('propuesta','programada','en_camino','en_atencion');
      PERFORM orders.actualizar_ocupacion(v_o.tecnico_id);
    END IF;
END $$ LANGUAGE plpgsql;
