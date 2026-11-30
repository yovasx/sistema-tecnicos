-- La oferta actual es una proyección compatible; cada envío conserva su intento.
ALTER TABLE orders.ofertas_orden ADD COLUMN intento INT NOT NULL DEFAULT 1 CHECK(intento BETWEEN 1 AND 3);
CREATE TABLE orders.envios_asignacion (
    orden_id BIGINT NOT NULL REFERENCES orders.ordenes_servicio(id) ON DELETE CASCADE,
    intento INT NOT NULL CHECK(intento BETWEEN 1 AND 3),
    tecnico_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    enviada_en TIMESTAMPTZ NOT NULL,
    expira_en TIMESTAMPTZ NOT NULL,
    estado TEXT NOT NULL,
    respondida_en TIMESTAMPTZ,
    criterios JSONB NOT NULL,
    PRIMARY KEY(orden_id,intento,tecnico_id)
);
CREATE FUNCTION orders.auditar_envio_asignacion() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO orders.envios_asignacion(orden_id,intento,tecnico_id,enviada_en,expira_en,estado,respondida_en,criterios)
    VALUES(NEW.orden_id,NEW.intento,NEW.tecnico_id,NEW.enviada_en,NEW.expira_en,NEW.estado::text,NEW.respondida_en,
        jsonb_build_object('origen',coalesce(nullif(current_setting('app.origen_despacho',true),''),'automatico'),
            'especialidad_compatible',true,'cobertura_compatible',true,
            'indice_reputacion',(SELECT indice_general FROM reputation.indices_reputacion WHERE tecnico_id=NEW.tecnico_id),
            'distancia_reciente_metros',NEW.distancia_metros,
            'ultima_asignacion',(SELECT max(asignado_en) FROM orders.ordenes_servicio WHERE tecnico_id=NEW.tecnico_id)))
    ON CONFLICT(orden_id,intento,tecnico_id) DO UPDATE SET estado=EXCLUDED.estado,respondida_en=EXCLUDED.respondida_en;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_envio_asignacion AFTER INSERT OR UPDATE ON orders.ofertas_orden
FOR EACH ROW EXECUTE FUNCTION orders.auditar_envio_asignacion();
-- No reconstruir criterios históricos que no se registraron.
INSERT INTO orders.envios_asignacion
SELECT orden_id,1,tecnico_id,enviada_en,expira_en,estado::text,respondida_en,'{"origen":"anterior_sin_criterios"}'::jsonb
FROM orders.ofertas_orden;

CREATE FUNCTION orders.tecnico_sin_ocupacion(p_tecnico BIGINT) RETURNS BOOLEAN AS $$
    SELECT NOT EXISTS(SELECT 1 FROM orders.ordenes_servicio WHERE tecnico_id=p_tecnico AND estado NOT IN ('finalizado','cancelado'));
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION orders.generar_ofertas(p_orden BIGINT,p_limite INT DEFAULT 6,p_minutos INT DEFAULT 2)
RETURNS INT AS $$
DECLARE v_o orders.ordenes_servicio; v_b orders.busquedas_servicio; v_n INT; v_cupo INT;
BEGIN
    IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 20 OR p_minutos IS NULL OR p_minutos NOT BETWEEN 1 AND 15 THEN
        RAISE EXCEPTION 'Los parámetros de asignación no son válidos.'; END IF;
    SELECT * INTO v_o FROM orders.ordenes_servicio WHERE id=p_orden FOR UPDATE;
    SELECT * INTO v_b FROM orders.busquedas_servicio WHERE orden_id=p_orden;
    IF v_o.id IS NULL OR v_o.estado<>'solicitado' OR v_o.tecnico_id IS NOT NULL
        OR v_b.estado<>'buscando' OR v_b.hasta<=clock_timestamp() THEN RETURN 0; END IF;
    SELECT greatest(0,18-count(*)) INTO v_cupo FROM orders.envios_asignacion WHERE orden_id=p_orden AND intento=v_b.intento;
    WITH candidatos AS (
        SELECT p.usuario_id,CASE WHEN ub.actualizado_en>clock_timestamp()-interval '30 seconds'
            THEN ST_Distance(ub.punto,v_o.ubicacion_cliente) END distancia,
            coalesce(ir.indice_general,50) indice,
            (SELECT max(asignado_en) FROM orders.ordenes_servicio WHERE tecnico_id=p.usuario_id) ultima
        FROM identity.perfiles_tecnico p JOIN identity.usuarios u ON u.id=p.usuario_id
        LEFT JOIN geo.ubicacion_actual ub ON ub.tecnico_id=p.usuario_id
        LEFT JOIN reputation.indices_reputacion ir ON ir.tecnico_id=p.usuario_id
        WHERE u.activo AND u.eliminado_en IS NULL AND p.estado_validacion='aprobado' AND p.disponibilidad='disponible'
          AND EXISTS(SELECT 1 FROM identity.tecnico_especialidades e WHERE e.tecnico_id=p.usuario_id AND e.categoria_id=v_o.categoria_id)
          AND EXISTS(SELECT 1 FROM geo.zonas_cobertura z WHERE z.tecnico_id=p.usuario_id AND z.activo
            AND ST_Covers(z.poligono::geometry,v_o.ubicacion_cliente::geometry))
          AND orders.tecnico_sin_ocupacion(p.usuario_id)
          AND NOT EXISTS(SELECT 1 FROM orders.envios_asignacion f WHERE f.orden_id=p_orden AND f.tecnico_id=p.usuario_id
            AND (f.intento=v_b.intento OR f.estado='rechazada' OR f.enviada_en>clock_timestamp()-interval '15 minutes'))
        ORDER BY distancia NULLS LAST,indice DESC,ultima NULLS FIRST,p.usuario_id LIMIT least(p_limite,v_cupo)
    ), nuevas AS (
        INSERT INTO orders.ofertas_orden(orden_id,tecnico_id,intento,distancia_metros,expira_en)
        SELECT p_orden,usuario_id,v_b.intento,distancia,least(v_b.hasta,clock_timestamp()+p_minutos*interval '1 minute') FROM candidatos
        ON CONFLICT(orden_id,tecnico_id) DO UPDATE SET intento=EXCLUDED.intento,estado='enviada',enviada_en=clock_timestamp(),
            expira_en=EXCLUDED.expira_en,respondida_en=NULL,distancia_metros=EXCLUDED.distancia_metros
        RETURNING tecnico_id
    )
    INSERT INTO notification.notificaciones(usuario_id,orden_id,tipo,mensaje)
    SELECT tecnico_id,p_orden,'oferta_orden','Tienes una atención compatible con tu especialidad y zona.' FROM nuevas;
    GET DIAGNOSTICS v_n=ROW_COUNT;
    RETURN v_n;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION orders.mantener_ofertas() RETURNS INT AS $$
DECLARE v_id BIGINT; v_n INT:=0;
BEGIN
    IF NOT pg_try_advisory_xact_lock(260026) THEN RETURN 0; END IF;
    PERFORM orders.expirar_ofertas();
    FOR v_id IN SELECT o.id FROM orders.ordenes_servicio o JOIN orders.busquedas_servicio b ON b.orden_id=o.id
      WHERE o.estado='solicitado' AND o.tecnico_id IS NULL AND b.estado='buscando'
      AND (b.hasta<=clock_timestamp() OR (SELECT count(*) FROM orders.envios_asignacion f
        WHERE f.orden_id=o.id AND f.intento=b.intento)>=18)
      AND NOT EXISTS(SELECT 1 FROM orders.ofertas_orden WHERE orden_id=o.id AND estado='enviada' AND expira_en>clock_timestamp())
      ORDER BY o.id LIMIT 50 FOR UPDATE OF o SKIP LOCKED
    LOOP
        UPDATE orders.busquedas_servicio SET estado='sin_disponibilidad' WHERE orden_id=v_id;
        PERFORM orders.registrar_evento_atencion(v_id,'sin_disponibilidad','La búsqueda terminó sin asignación. Puedes reintentar o solicitar coordinación.');
    END LOOP;
    FOR v_id IN SELECT o.id FROM orders.ordenes_servicio o JOIN orders.busquedas_servicio b ON b.orden_id=o.id
      WHERE o.estado='solicitado' AND o.tecnico_id IS NULL AND b.estado='buscando' AND b.hasta>clock_timestamp()
      AND NOT EXISTS(SELECT 1 FROM orders.ofertas_orden WHERE orden_id=o.id AND estado='enviada' AND expira_en>clock_timestamp())
      ORDER BY o.id LIMIT 50 FOR UPDATE OF o SKIP LOCKED
    LOOP v_n:=v_n+orders.generar_ofertas(v_id); END LOOP;
    RETURN v_n;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION orders.tomar_servicio(p_orden BIGINT) RETURNS BOOLEAN AS $$
DECLARE v_id BIGINT:=identity.tecnico_operativo(); v_o orders.ordenes_servicio; v_f BIGINT; v_b orders.busquedas_servicio;
BEGIN
    SELECT * INTO v_o FROM orders.ordenes_servicio WHERE id=p_orden FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La solicitud no está disponible.' USING ERRCODE='P0424'; END IF;
    IF v_o.tecnico_id=v_id THEN RETURN TRUE; END IF;
    SELECT * INTO v_b FROM orders.busquedas_servicio WHERE orden_id=p_orden;
    IF v_o.estado<>'solicitado' OR v_o.tecnico_id IS NOT NULL OR v_b.estado<>'buscando' OR v_b.hasta<=clock_timestamp() THEN RETURN FALSE; END IF;
    SELECT id INTO v_f FROM orders.ofertas_orden WHERE orden_id=p_orden AND tecnico_id=v_id
      AND intento=v_b.intento AND estado='enviada' AND expira_en>clock_timestamp();
    IF v_f IS NULL THEN
        -- El panel no renueva ofertas rechazadas/vencidas ni elude el cupo por intento.
        IF EXISTS(SELECT 1 FROM orders.envios_asignacion WHERE orden_id=p_orden AND tecnico_id=v_id
            AND (intento=v_b.intento OR estado='rechazada' OR enviada_en>clock_timestamp()-interval '15 minutes'))
            OR (SELECT count(*) FROM orders.envios_asignacion WHERE orden_id=p_orden AND intento=v_b.intento)>=18 THEN RETURN FALSE; END IF;
        PERFORM set_config('app.origen_despacho','panel_tecnico',true);
        INSERT INTO orders.ofertas_orden(orden_id,tecnico_id,intento,expira_en)
        VALUES(p_orden,v_id,v_b.intento,least(v_b.hasta,clock_timestamp()+interval '1 minute'))
        ON CONFLICT(orden_id,tecnico_id) DO UPDATE SET intento=EXCLUDED.intento,estado='enviada',
            enviada_en=clock_timestamp(),expira_en=EXCLUDED.expira_en,respondida_en=NULL RETURNING id INTO v_f;
    END IF;
    RETURN orders.aceptar_oferta(v_f,v_id);
END $$ LANGUAGE plpgsql;
