CREATE TABLE orders.pausas_visita (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    causa TEXT NOT NULL CHECK(causa IN ('repuesto','cliente','coordinacion','correccion','otra')),
    motivo TEXT NOT NULL,
    iniciada_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    terminada_en TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_pausa_abierta ON orders.pausas_visita(orden_id) WHERE terminada_en IS NULL;
CREATE FUNCTION orders.medicion_pausa() RETURNS TRIGGER AS $$
DECLARE v_causa TEXT:=nullif(current_setting('app.causa_pausa',true),'');
BEGIN
    IF NEW.pausa_motivo IS DISTINCT FROM OLD.pausa_motivo THEN
      UPDATE orders.pausas_visita SET terminada_en=clock_timestamp() WHERE orden_id=NEW.orden_id AND terminada_en IS NULL;
      IF NEW.pausa_motivo IS NOT NULL THEN
        IF v_causa IS NULL OR v_causa NOT IN ('repuesto','cliente','coordinacion','correccion','otra') THEN
          v_causa:=CASE WHEN NEW.correccion_pendiente THEN 'correccion' ELSE 'otra' END; END IF;
        INSERT INTO orders.pausas_visita(orden_id,causa,motivo) VALUES(NEW.orden_id,v_causa,NEW.pausa_motivo);
      END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_medicion_pausa AFTER UPDATE ON orders.atenciones FOR EACH ROW EXECUTE FUNCTION orders.medicion_pausa();
ALTER TABLE orders.entregas ADD COLUMN observada_en TIMESTAMPTZ;
CREATE FUNCTION orders.marcar_observacion() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.conformidad='observado' AND NEW.observada_en IS NULL THEN NEW.observada_en:=clock_timestamp(); END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_observacion_entrega BEFORE INSERT OR UPDATE ON orders.entregas FOR EACH ROW EXECUTE FUNCTION orders.marcar_observacion();
CREATE TABLE billing.respuestas_cotizacion (
    cotizacion_id BIGINT PRIMARY KEY REFERENCES billing.cotizaciones(id) ON DELETE CASCADE,
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    respuesta TEXT NOT NULL CHECK(respuesta IN ('aceptada','rechazada')),
    respondida_en TIMESTAMPTZ NOT NULL
);
INSERT INTO billing.respuestas_cotizacion
SELECT id,orden_id,estado::text,respondida_en FROM billing.cotizaciones
WHERE estado IN ('aceptada','rechazada') AND respondida_en IS NOT NULL;
CREATE FUNCTION billing.conservar_respuesta_cotizacion() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.estado IN ('aceptada','rechazada') AND NEW.respondida_en IS NOT NULL THEN
      INSERT INTO billing.respuestas_cotizacion VALUES(NEW.id,NEW.orden_id,NEW.estado::text,NEW.respondida_en) ON CONFLICT DO NOTHING; END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_respuesta_cotizacion AFTER INSERT OR UPDATE ON billing.cotizaciones
FOR EACH ROW EXECUTE FUNCTION billing.conservar_respuesta_cotizacion();

ALTER FUNCTION orders.gestionar_visita(BIGINT,BIGINT,TEXT,TEXT) RENAME TO gestionar_visita_base_v32;
CREATE FUNCTION orders.gestionar_visita(p_visita BIGINT,p_revision BIGINT,p_accion TEXT,p_motivo TEXT) RETURNS VOID AS $$
DECLARE v orders.visitas;
BEGIN
    SELECT * INTO v FROM orders.visitas WHERE id=p_visita;
    IF v.id IS NULL THEN RAISE EXCEPTION 'La visita no está disponible.' USING ERRCODE='P0424'; END IF;
    IF p_accion IN ('aceptar','iniciar') THEN
      PERFORM identity.tecnico_operativo();
      IF NOT EXISTS(SELECT 1 FROM orders.horarios_tecnico WHERE tecnico_id=v.tecnico_id
        AND dia=extract(isodow FROM v.inicio_previsto AT TIME ZONE 'America/La_Paz')
        AND desde<=(v.inicio_previsto AT TIME ZONE 'America/La_Paz')::time
        AND hasta>=(v.fin_previsto AT TIME ZONE 'America/La_Paz')::time)
        OR NOT EXISTS(SELECT 1 FROM orders.ordenes_servicio o JOIN orders.categorias_servicio c ON c.id=o.categoria_id AND c.activa
          JOIN identity.usuarios u ON u.id=o.cliente_id AND u.activo AND u.eliminado_en IS NULL WHERE o.id=v.orden_id)
        OR NOT EXISTS(SELECT 1 FROM identity.perfiles_tecnico WHERE usuario_id=v.tecnico_id AND disponibilidad<>'fuera_servicio') THEN
        RAISE EXCEPTION 'Cambió el horario, la cuenta o la disponibilidad. Solicita revisión de coordinación.' USING ERRCODE='P0409'; END IF;
    END IF;
    PERFORM orders.gestionar_visita_base_v32(p_visita,p_revision,p_accion,p_motivo);
    IF p_accion='iniciar' THEN
      UPDATE orders.visitas SET tipo='correccion' WHERE id=p_visita
        AND EXISTS(SELECT 1 FROM orders.atenciones WHERE orden_id=v.orden_id AND correccion_pendiente);
    END IF;
END $$ LANGUAGE plpgsql;

ALTER FUNCTION admin_svc.resolver_atencion(BIGINT,BIGINT,TEXT,TEXT,TIMESTAMPTZ) RENAME TO resolver_atencion_base_v32;
CREATE FUNCTION admin_svc.resolver_atencion(p_orden BIGINT,p_revision BIGINT,p_accion TEXT,p_motivo TEXT,p_fecha TIMESTAMPTZ)
RETURNS VOID AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision);
BEGIN
    PERFORM orders.exigir_coordinacion();
    IF p_accion IN ('cancelar','reprogramar') AND EXISTS(SELECT 1 FROM orders.entregas WHERE orden_id=p_orden)
      AND NOT (p_accion='reprogramar' AND EXISTS(SELECT 1 FROM orders.atenciones WHERE orden_id=p_orden AND correccion_pendiente)) THEN
      RAISE EXCEPTION 'Ya existe una entrega. Autoriza su corrección o resuelve el cierre; no canceles el trabajo registrado.' USING ERRCODE='P0409'; END IF;
    IF p_accion='llegada_justificada' AND geo.orden_en_trayecto(p_orden) AND v_o.estado<>'en_camino' THEN
      IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Justifica la confirmación de llegada.'; END IF;
      UPDATE orders.atenciones SET llegada_verificada_en=clock_timestamp(),codigo_hash=NULL,codigo_expira=NULL WHERE orden_id=p_orden;
      PERFORM orders.registrar_evento_atencion(p_orden,'coordinacion_llegada_justificada',p_motivo);
    ELSE PERFORM admin_svc.resolver_atencion_base_v32(p_orden,p_revision,p_accion,p_motivo,p_fecha); END IF;
END $$ LANGUAGE plpgsql;

CREATE FUNCTION orders.cerrar_pausa_y_resultado() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.estado IN ('finalizado','cancelado') THEN
      UPDATE orders.pausas_visita SET terminada_en=clock_timestamp() WHERE orden_id=NEW.id AND terminada_en IS NULL;
      IF NEW.estado='cancelado' THEN UPDATE orders.atenciones SET resultado_cierre=coalesce(resultado_cierre,
        CASE WHEN NEW.llegada_en IS NULL THEN 'cancelacion_previa' ELSE 'otro_sin_reparacion' END) WHERE orden_id=NEW.id; END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER zz_resultado_cierre AFTER UPDATE OF estado ON orders.ordenes_servicio
FOR EACH ROW EXECUTE FUNCTION orders.cerrar_pausa_y_resultado();

-- Un trayecto de continuación no permite saltar directamente a una entrega.
CREATE FUNCTION orders.validar_visita_propietario() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.estado IN ('en_camino','en_atencion') AND NOT EXISTS(SELECT 1 FROM orders.ordenes_servicio
      WHERE id=NEW.orden_id AND tecnico_id=NEW.tecnico_id AND estado NOT IN ('finalizado','cancelado')) THEN
      RAISE EXCEPTION 'La visita activa debe pertenecer al técnico responsable de la orden.' USING ERRCODE='P0409'; END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_propietario_visita BEFORE INSERT OR UPDATE ON orders.visitas FOR EACH ROW EXECUTE FUNCTION orders.validar_visita_propietario();
