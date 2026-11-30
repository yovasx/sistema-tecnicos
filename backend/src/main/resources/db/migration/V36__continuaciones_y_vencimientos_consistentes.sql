CREATE OR REPLACE FUNCTION orders.sincronizar_visita_atencion() RETURNS TRIGGER AS $$
DECLARE v_t BIGINT;
BEGIN
    SELECT tecnico_id INTO v_t FROM orders.ordenes_servicio WHERE id=NEW.orden_id;
    -- Borrar la llegada anterior al iniciar otro trayecto no confirma la nueva.
    IF NEW.llegada_verificada_en IS NOT NULL AND NEW.llegada_verificada_en IS DISTINCT FROM OLD.llegada_verificada_en THEN
      UPDATE orders.visitas SET estado='en_atencion',llegada_en=clock_timestamp(),revision=revision+1
        WHERE orden_id=NEW.orden_id AND estado='en_camino'; END IF;
    IF NEW.entregado_en IS NOT NULL AND OLD.entregado_en IS NULL THEN
      UPDATE orders.visitas SET estado='terminada',terminada_en=clock_timestamp(),resultado='entrega',revision=revision+1
        WHERE orden_id=NEW.orden_id AND estado IN ('en_camino','en_atencion');
      PERFORM orders.actualizar_ocupacion(v_t); END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION orders.mantener_agenda() RETURNS VOID AS $$
DECLARE item orders.visitas; recomendacion orders.recomendaciones_mantenimiento;
BEGIN
    IF NOT pg_try_advisory_xact_lock(320033) THEN RETURN; END IF;
    FOR item IN SELECT v.* FROM orders.visitas v JOIN orders.ordenes_servicio o ON o.id=v.orden_id
      WHERE v.estado='propuesta' AND v.vence_en<=clock_timestamp() FOR UPDATE OF o SKIP LOCKED LOOP
      UPDATE orders.visitas SET estado='vencida',revision=revision+1 WHERE id=item.id AND estado='propuesta';
      IF FOUND THEN PERFORM orders.registrar_evento_atencion(item.orden_id,'visita_vencida','La propuesta de visita venció sin confirmación. Coordinación debe revisarla.'); END IF;
    END LOOP;
    FOR recomendacion IN SELECT m.* FROM orders.recomendaciones_mantenimiento m JOIN identity.usuarios u ON u.id=m.cliente_id
      JOIN orders.equipos_cliente e ON e.id=m.equipo_id
      WHERE m.estado='pendiente' AND m.notificado_en IS NULL AND u.activo AND u.eliminado_en IS NULL AND e.activo
      AND m.fecha<=(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date+7 FOR UPDATE OF m SKIP LOCKED LOOP
      INSERT INTO notification.notificaciones(usuario_id,orden_id,tipo,mensaje)
        VALUES(recomendacion.cliente_id,recomendacion.orden_id,'cambio_estado','Tienes una recomendación de mantenimiento próxima o vencida. Revisa tus equipos.');
      UPDATE orders.recomendaciones_mantenimiento SET notificado_en=clock_timestamp() WHERE id=recomendacion.id;
    END LOOP;
END $$ LANGUAGE plpgsql;

ALTER FUNCTION orders.generar_ofertas(BIGINT,INT,INT) RENAME TO generar_ofertas_base_v31;
CREATE FUNCTION orders.generar_ofertas(p_orden BIGINT,p_limite INT DEFAULT 6,p_minutos INT DEFAULT 2) RETURNS INT AS $$
BEGIN
    IF EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=p_orden AND estado IN ('propuesta','programada')) THEN RETURN 0; END IF;
    RETURN orders.generar_ofertas_base_v31(p_orden,p_limite,p_minutos);
END $$ LANGUAGE plpgsql;
