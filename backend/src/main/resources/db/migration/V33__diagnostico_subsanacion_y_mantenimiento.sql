ALTER TABLE orders.atenciones ADD COLUMN resultado_cierre TEXT CHECK(resultado_cierre IN
    ('reparado','cancelacion_previa','cliente_ausente','presupuesto_rechazado','no_reparable','sin_falla','otro_sin_reparacion'));
ALTER TABLE orders.atenciones ADD COLUMN correccion_pendiente BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE orders.diagnosticos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    hallazgo TEXT NOT NULL CHECK(length(btrim(hallazgo)) BETWEEN 20 AND 2000),
    resultado TEXT NOT NULL CHECK(resultado IN ('reparacion_propuesta','sin_falla','no_reparable','falta_repuesto','otra_especialidad')),
    recomendacion TEXT NOT NULL CHECK(length(btrim(recomendacion)) BETWEEN 10 AND 2000),
    repuesto TEXT CHECK(length(repuesto)<=500),
    responsable_repuesto TEXT CHECK(responsable_repuesto IN ('empresa','cliente')),
    fecha_repuesto DATE,
    actor_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE orders.entregas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    version INT NOT NULL,
    trabajo TEXT NOT NULL,
    evidencia_url TEXT,
    entregado_en TIMESTAMPTZ NOT NULL,
    conformidad TEXT NOT NULL,
    respuesta TEXT,
    respondida_en TIMESTAMPTZ,
    mantenimiento DATE,
    UNIQUE(orden_id,version)
);
INSERT INTO orders.entregas(orden_id,version,trabajo,evidencia_url,entregado_en,conformidad,respuesta,mantenimiento)
SELECT orden_id,1,trabajo_realizado,evidencia_url,entregado_en,conformidad,respuesta_cliente,proximo_mantenimiento
FROM orders.atenciones WHERE entregado_en IS NOT NULL;
CREATE FUNCTION orders.conservar_entrega() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.entregado_en IS NOT NULL AND OLD.entregado_en IS NULL THEN
      INSERT INTO orders.entregas(orden_id,version,trabajo,evidencia_url,entregado_en,conformidad,mantenimiento)
      SELECT NEW.orden_id,coalesce(max(version),0)+1,NEW.trabajo_realizado,NEW.evidencia_url,NEW.entregado_en,
        NEW.conformidad,NEW.proximo_mantenimiento FROM orders.entregas WHERE orden_id=NEW.orden_id;
    ELSIF NEW.entregado_en IS NOT NULL AND NEW.conformidad IS DISTINCT FROM OLD.conformidad THEN
      UPDATE orders.entregas SET conformidad=NEW.conformidad,respuesta=NEW.respuesta_cliente,respondida_en=clock_timestamp()
      WHERE orden_id=NEW.orden_id AND version=(SELECT max(version) FROM orders.entregas WHERE orden_id=NEW.orden_id);
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_version_entrega AFTER UPDATE ON orders.atenciones FOR EACH ROW EXECUTE FUNCTION orders.conservar_entrega();

CREATE FUNCTION orders.registrar_diagnostico(p_orden BIGINT,p_revision BIGINT,p_hallazgo TEXT,p_resultado TEXT,
    p_recomendacion TEXT,p_repuesto TEXT,p_responsable TEXT,p_fecha DATE) RETURNS BIGINT AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision); v_id BIGINT;
BEGIN
    IF v_o.tecnico_id IS DISTINCT FROM orders.usuario_actual() OR v_o.estado NOT IN ('en_diagnostico','en_reparacion')
      OR NOT EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=p_orden AND estado='en_atencion')
      OR EXISTS(SELECT 1 FROM orders.atenciones WHERE orden_id=p_orden AND entregado_en IS NOT NULL) THEN
      RAISE EXCEPTION 'Registra el diagnóstico durante una visita en atención, antes de entregar.' USING ERRCODE='P0409'; END IF;
    IF p_repuesto IS NOT NULL AND length(btrim(p_repuesto))>0 AND (p_responsable IS NULL OR p_responsable NOT IN ('empresa','cliente')) THEN
      RAISE EXCEPTION 'Indica quién conseguirá el repuesto.'; END IF;
    IF p_fecha IS NOT NULL AND p_fecha<(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date THEN
      RAISE EXCEPTION 'La fecha estimada del repuesto no puede estar en el pasado.'; END IF;
    INSERT INTO orders.diagnosticos(orden_id,hallazgo,resultado,recomendacion,repuesto,responsable_repuesto,fecha_repuesto,actor_id)
    VALUES(p_orden,btrim(p_hallazgo),p_resultado,btrim(p_recomendacion),nullif(btrim(p_repuesto),''),p_responsable,p_fecha,orders.usuario_actual())
    RETURNING id INTO v_id;
    PERFORM orders.registrar_evento_atencion(p_orden,'diagnostico','Se registró una nueva versión del diagnóstico técnico.');
    RETURN v_id;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION orders.autorizar_correccion(p_orden BIGINT,p_revision BIGINT,p_motivo TEXT) RETURNS VOID AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision);
BEGIN
    PERFORM orders.exigir_coordinacion();
    IF v_o.estado<>'en_reparacion' OR NOT EXISTS(SELECT 1 FROM orders.atenciones WHERE orden_id=p_orden AND conformidad='observado') THEN
      RAISE EXCEPTION 'Solo puedes autorizar una corrección de una entrega observada.' USING ERRCODE='P0409'; END IF;
    IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Describe la corrección autorizada.'; END IF;
    UPDATE orders.atenciones SET trabajo_realizado=NULL,evidencia_url=NULL,entregado_en=NULL,conformidad=NULL,respuesta_cliente=NULL,
      proximo_mantenimiento=NULL,correccion_pendiente=true,pausa_motivo='Corrección autorizada: '||btrim(p_motivo),
      reanudar_en=NULL,incidencia=NULL WHERE orden_id=p_orden;
    PERFORM orders.registrar_evento_atencion(p_orden,'correccion_autorizada',p_motivo);
END $$ LANGUAGE plpgsql;

CREATE FUNCTION orders.cerrar_sin_reparacion(p_orden BIGINT,p_revision BIGINT,p_resultado TEXT,p_motivo TEXT) RETURNS VOID AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision);
BEGIN
    PERFORM orders.exigir_coordinacion();
    IF p_resultado IS NULL OR p_resultado NOT IN ('cancelacion_previa','cliente_ausente','presupuesto_rechazado','no_reparable','sin_falla','otro_sin_reparacion') THEN
      RAISE EXCEPTION 'Selecciona el resultado real de la atención.'; END IF;
    IF v_o.estado IN ('finalizado','cancelado') OR EXISTS(SELECT 1 FROM orders.entregas WHERE orden_id=p_orden) THEN
      RAISE EXCEPTION 'La orden ya tiene una entrega o está cerrada. Resuelve su entrega sin cancelar el trabajo registrado.' USING ERRCODE='P0409'; END IF;
    IF p_resultado='cancelacion_previa' AND (v_o.llegada_en IS NOT NULL OR EXISTS(SELECT 1 FROM orders.visitas
      WHERE orden_id=p_orden AND llegada_en IS NOT NULL)) THEN
      RAISE EXCEPTION 'Ya hubo atención: selecciona una causa de cierre posterior a la visita.' USING ERRCODE='P0409'; END IF;
    IF p_resultado IN ('no_reparable','sin_falla') AND NOT EXISTS(
      SELECT 1 FROM orders.diagnosticos WHERE orden_id=p_orden AND resultado=p_resultado) THEN
      RAISE EXCEPTION 'Registra primero el diagnóstico que respalda ese resultado.' USING ERRCODE='P0409'; END IF;
    IF p_resultado='presupuesto_rechazado' AND NOT EXISTS(SELECT 1 FROM billing.cotizaciones WHERE orden_id=p_orden AND estado='rechazada') THEN
      RAISE EXCEPTION 'No existe una cotización rechazada que respalde el cierre.' USING ERRCODE='P0409'; END IF;
    PERFORM admin_svc.resolver_atencion(p_orden,p_revision,'cancelar',p_motivo,NULL);
    UPDATE orders.atenciones SET resultado_cierre=p_resultado WHERE orden_id=p_orden;
END $$ LANGUAGE plpgsql;

CREATE TABLE orders.recomendaciones_mantenimiento (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL UNIQUE REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    equipo_id BIGINT NOT NULL REFERENCES orders.equipos_cliente(id),
    cliente_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    fecha DATE NOT NULL,
    revision BIGINT NOT NULL DEFAULT 0,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','solicitado','descartado','sustituida')),
    motivo TEXT,
    orden_siguiente BIGINT REFERENCES orders.ordenes_servicio(id),
    notificado_en TIMESTAMPTZ
);
CREATE FUNCTION orders.registrar_mantenimiento_final() RETURNS TRIGGER AS $$
DECLARE v_e BIGINT; v_fecha DATE;
BEGIN
    IF NEW.estado='finalizado' AND OLD.estado<>'finalizado' THEN
      UPDATE orders.atenciones SET resultado_cierre='reparado',correccion_pendiente=false WHERE orden_id=NEW.id;
      SELECT equipo_id INTO v_e FROM orders.equipos_orden WHERE orden_id=NEW.id;
      SELECT proximo_mantenimiento INTO v_fecha FROM orders.atenciones WHERE orden_id=NEW.id;
      -- Una nueva intervención deja las recomendaciones anteriores para revisión histórica.
      UPDATE orders.recomendaciones_mantenimiento SET estado='sustituida',revision=revision+1,
        motivo='Existe una intervención posterior; revisa su recomendación.' WHERE equipo_id=v_e AND estado='pendiente';
      IF v_e IS NOT NULL AND v_fecha IS NOT NULL THEN
        INSERT INTO orders.recomendaciones_mantenimiento(orden_id,equipo_id,cliente_id,fecha)
          VALUES(NEW.id,v_e,NEW.cliente_id,v_fecha) ON CONFLICT DO NOTHING; END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER zz_mantenimiento_final AFTER UPDATE OF estado ON orders.ordenes_servicio
FOR EACH ROW EXECUTE FUNCTION orders.registrar_mantenimiento_final();
CREATE FUNCTION orders.gestionar_mantenimiento(p_id BIGINT,p_revision BIGINT,p_accion TEXT,p_fecha DATE,p_motivo TEXT) RETURNS VOID AS $$
DECLARE v_r orders.recomendaciones_mantenimiento;
BEGIN
    PERFORM 1 FROM identity.usuarios WHERE id=orders.usuario_actual() AND activo AND eliminado_en IS NULL FOR UPDATE;
    SELECT * INTO v_r FROM orders.recomendaciones_mantenimiento WHERE id=p_id AND cliente_id=orders.usuario_actual() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La recomendación no está disponible.' USING ERRCODE='P0424'; END IF;
    IF p_revision IS NULL OR v_r.revision<>p_revision OR v_r.estado<>'pendiente' THEN
      RAISE EXCEPTION 'La recomendación cambió. Actualiza la lista.' USING ERRCODE='P0409'; END IF;
    IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Describe el motivo de la decisión.'; END IF;
    IF p_accion='posponer' AND p_fecha>(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date
      AND p_fecha<=(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date+730 THEN
      UPDATE orders.recomendaciones_mantenimiento SET fecha=p_fecha,motivo=p_motivo,notificado_en=NULL,revision=revision+1 WHERE id=p_id;
    ELSIF p_accion='descartar' THEN
      UPDATE orders.recomendaciones_mantenimiento SET estado='descartado',motivo=p_motivo,revision=revision+1 WHERE id=p_id;
    ELSE RAISE EXCEPTION 'Selecciona una acción y fecha válidas.'; END IF;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION orders.vincular_mantenimiento(p_orden BIGINT,p_id BIGINT) RETURNS VOID AS $$
DECLARE v_r orders.recomendaciones_mantenimiento; v_cliente BIGINT:=orders.usuario_actual();
BEGIN
    SELECT * INTO v_r FROM orders.recomendaciones_mantenimiento WHERE id=p_id AND cliente_id=v_cliente FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La recomendación no está disponible.' USING ERRCODE='P0424'; END IF;
    IF v_r.orden_siguiente=p_orden THEN RETURN; END IF;
    IF v_r.estado<>'pendiente' OR NOT EXISTS(SELECT 1 FROM orders.equipos_orden e JOIN orders.ordenes_servicio o ON o.id=e.orden_id
      WHERE e.orden_id=p_orden AND e.equipo_id=v_r.equipo_id AND o.cliente_id=v_cliente) THEN
      RAISE EXCEPTION 'La recomendación ya fue gestionada o corresponde a otro equipo.' USING ERRCODE='P0409'; END IF;
    UPDATE orders.recomendaciones_mantenimiento SET estado='solicitado',orden_siguiente=p_orden,revision=revision+1 WHERE id=p_id;
    PERFORM orders.registrar_evento_atencion(p_orden,'origen_mantenimiento','Solicitud creada a partir de una recomendación de mantenimiento.');
END $$ LANGUAGE plpgsql;
CREATE FUNCTION orders.mantener_agenda() RETURNS VOID AS $$
DECLARE v orders.visitas; r orders.recomendaciones_mantenimiento;
BEGIN
    IF NOT pg_try_advisory_xact_lock(320033) THEN RETURN; END IF;
    FOR v IN SELECT v.* FROM orders.visitas v JOIN orders.ordenes_servicio o ON o.id=v.orden_id
      WHERE v.estado='propuesta' AND v.vence_en<=clock_timestamp() FOR UPDATE OF o SKIP LOCKED LOOP
      UPDATE orders.visitas SET estado='vencida',revision=revision+1 WHERE id=v.id;
      PERFORM orders.registrar_evento_atencion(v.orden_id,'visita_vencida','La propuesta de visita venció sin confirmación. Coordinación debe revisarla.');
    END LOOP;
    FOR r IN SELECT m.* FROM orders.recomendaciones_mantenimiento m JOIN identity.usuarios u ON u.id=m.cliente_id
      JOIN orders.equipos_cliente e ON e.id=m.equipo_id
      WHERE m.estado='pendiente' AND m.notificado_en IS NULL AND u.activo AND u.eliminado_en IS NULL AND e.activo
      AND m.fecha<=(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date+7 FOR UPDATE OF m SKIP LOCKED LOOP
      INSERT INTO notification.notificaciones(usuario_id,orden_id,tipo,mensaje)
        VALUES(r.cliente_id,r.orden_id,'cambio_estado','Tienes una recomendación de mantenimiento próxima o vencida. Revisa tus equipos.');
      UPDATE orders.recomendaciones_mantenimiento SET notificado_en=clock_timestamp() WHERE id=r.id;
    END LOOP;
END $$ LANGUAGE plpgsql;
CREATE TABLE orders.informes_servicio (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    version INT NOT NULL,
    revision_atencion BIGINT NOT NULL,
    definitivo BOOLEAN NOT NULL,
    contenido TEXT NOT NULL,
    emitido_por BIGINT NOT NULL REFERENCES identity.usuarios(id),
    emitido_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE(orden_id,version),
    UNIQUE(orden_id,revision_atencion)
);
