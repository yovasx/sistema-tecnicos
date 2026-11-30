CREATE TABLE orders.auditoria_agenda (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id BIGINT REFERENCES identity.usuarios(id),
    origen TEXT NOT NULL,
    antes JSONB,
    despues JSONB,
    motivo TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION orders.auditar_agenda() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO orders.auditoria_agenda(actor_id,origen,antes,despues,motivo)
      VALUES(orders.usuario_actual(),TG_TABLE_NAME,CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) END,to_jsonb(NEW),
        nullif(current_setting('app.motivo_agenda',true),''));
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_auditar_horario AFTER INSERT OR UPDATE ON orders.horarios_tecnico FOR EACH ROW EXECUTE FUNCTION orders.auditar_agenda();
CREATE TRIGGER tr_auditar_visita AFTER INSERT OR UPDATE ON orders.visitas FOR EACH ROW EXECUTE FUNCTION orders.auditar_agenda();
CREATE TRIGGER tr_auditar_configuracion AFTER UPDATE ON orders.configuracion_operativa FOR EACH ROW EXECUTE FUNCTION orders.auditar_agenda();
CREATE FUNCTION orders.guardar_configuracion(p_margen INT,p_duracion INT,p_motivo TEXT) RETURNS VOID AS $$
BEGIN
    PERFORM orders.exigir_coordinacion();
    IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Describe por qué cambias la configuración.'; END IF;
    IF EXISTS(SELECT 1 FROM orders.visitas WHERE estado IN ('propuesta','programada','en_camino','en_atencion') AND reserva IS NOT NULL) THEN
      RAISE EXCEPTION 'Conserva el margen vigente mientras existan reservas. Cancela o completa las visitas antes de cambiarlo.' USING ERRCODE='P0409'; END IF;
    PERFORM set_config('app.motivo_agenda',p_motivo,true);
    UPDATE orders.configuracion_operativa SET margen_minutos=p_margen,duracion_inmediata_minutos=p_duracion WHERE id=1;
END $$ LANGUAGE plpgsql;

-- No permitir que las vías antiguas eludan la presencia de una visita.
ALTER FUNCTION orders.avanzar_servicio_propio(BIGINT,TEXT) RENAME TO avanzar_servicio_base_v26_ampliado;
CREATE FUNCTION orders.avanzar_servicio_propio(p_orden BIGINT,p_accion TEXT) RETURNS VOID AS $$
BEGIN
    PERFORM orders.bloquear_atencion(p_orden);
    IF p_accion='reparacion' AND NOT EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=p_orden AND estado='en_atencion') THEN
      RAISE EXCEPTION 'Inicia o reanuda una visita en atención antes de reparar.' USING ERRCODE='P0409'; END IF;
    PERFORM orders.avanzar_servicio_base_v26_ampliado(p_orden,p_accion);
END $$ LANGUAGE plpgsql;
ALTER FUNCTION orders.entregar_trabajo(BIGINT,BIGINT,TEXT,TEXT,DATE) RENAME TO entregar_trabajo_base_v26;
CREATE FUNCTION orders.entregar_trabajo(p_orden BIGINT,p_revision BIGINT,p_trabajo TEXT,p_evidencia TEXT,p_mantenimiento DATE) RETURNS VOID AS $$
BEGIN
    PERFORM orders.bloquear_atencion(p_orden,p_revision);
    IF NOT EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=p_orden AND estado='en_atencion') THEN
      RAISE EXCEPTION 'La entrega requiere una visita en atención.' USING ERRCODE='P0409'; END IF;
    PERFORM orders.entregar_trabajo_base_v26(p_orden,p_revision,p_trabajo,p_evidencia,p_mantenimiento);
END $$ LANGUAGE plpgsql;

CREATE FUNCTION geo.orden_en_trayecto(p_orden BIGINT) RETURNS BOOLEAN AS $$
    SELECT EXISTS(SELECT 1 FROM orders.ordenes_servicio o JOIN orders.atenciones a ON a.orden_id=o.id
      WHERE o.id=p_orden AND o.estado NOT IN ('finalizado','cancelado') AND a.pausa_motivo IS NULL
      AND (EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=o.id AND estado='en_camino')
        OR (o.estado='en_camino' AND NOT EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=o.id))));
$$ LANGUAGE sql STABLE;

-- Adaptar únicamente las cinco funciones geográficas versionadas a la visita,
-- preservando todas sus comprobaciones de consentimiento, JWT y precisión.
DO $$
DECLARE firma TEXT; definicion TEXT;
BEGIN
    FOREACH firma IN ARRAY ARRAY[
      'geo.iniciar_sesion_gps(bigint,text,boolean,bigint,timestamp with time zone)',
      'geo.reportar_posicion_sesion(uuid,double precision,double precision,real,timestamp with time zone)',
      'geo.iniciar_sesion_gps_cliente(bigint,text,bigint,timestamp with time zone)',
      'geo.reportar_posicion_sesion_cliente(uuid,double precision,double precision,real,timestamp with time zone)',
      'geo.reportar_ubicacion_tecnico(bigint,bigint,double precision,double precision,real)'
    ] LOOP
      SELECT pg_get_functiondef(firma::regprocedure) INTO definicion;
      definicion:=replace(definicion,'AND estado=''en_camino''','AND geo.orden_en_trayecto(id)');
      definicion:=replace(definicion,'AND estado = ''en_camino''','AND geo.orden_en_trayecto(id)');
      definicion:=replace(definicion,'AND o.estado = ''en_camino''','AND geo.orden_en_trayecto(o.id)');
      definicion:=replace(definicion,'IF v_orden.estado NOT IN (''en_camino'',''en_diagnostico'') THEN','IF NOT geo.orden_en_trayecto(p_orden_id) THEN');
      EXECUTE definicion;
    END LOOP;
END $$;
ALTER TABLE geo.sesiones_seguimiento ADD COLUMN visita_id BIGINT REFERENCES orders.visitas(id) ON DELETE CASCADE;
ALTER TABLE geo.sesiones_gps_cliente ADD COLUMN visita_id BIGINT REFERENCES orders.visitas(id) ON DELETE CASCADE;
ALTER TABLE identity.tickets_seguimiento ADD COLUMN visita_id BIGINT REFERENCES orders.visitas(id) ON DELETE CASCADE;
CREATE FUNCTION geo.vincular_visita_gps() RETURNS TRIGGER AS $$
BEGIN
    IF NOT geo.orden_en_trayecto(NEW.orden_id) THEN
      RAISE EXCEPTION 'La visita no admite seguimiento.' USING ERRCODE='P0424'; END IF;
    SELECT id INTO NEW.visita_id FROM orders.visitas WHERE orden_id=NEW.orden_id AND estado='en_camino';
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_visita_gps_tecnico BEFORE INSERT ON geo.sesiones_seguimiento FOR EACH ROW EXECUTE FUNCTION geo.vincular_visita_gps();
CREATE TRIGGER tr_visita_gps_cliente BEFORE INSERT ON geo.sesiones_gps_cliente FOR EACH ROW EXECUTE FUNCTION geo.vincular_visita_gps();
CREATE TRIGGER tr_visita_ticket BEFORE INSERT ON identity.tickets_seguimiento FOR EACH ROW EXECUTE FUNCTION geo.vincular_visita_gps();
CREATE FUNCTION geo.retirar_posiciones_visita() RETURNS TRIGGER AS $$
BEGIN
    IF OLD.estado='en_camino' AND NEW.estado<>'en_camino' THEN
      UPDATE geo.sesiones_seguimiento SET cerrada_en=coalesce(cerrada_en,clock_timestamp()) WHERE orden_id=NEW.orden_id AND cerrada_en IS NULL;
      UPDATE geo.sesiones_gps_cliente SET cerrada_en=coalesce(cerrada_en,clock_timestamp()) WHERE orden_id=NEW.orden_id AND cerrada_en IS NULL;
      DELETE FROM geo.ubicacion_actual WHERE orden_id=NEW.orden_id;
      DELETE FROM geo.ubicacion_cliente_actual WHERE orden_id=NEW.orden_id;
      DELETE FROM identity.tickets_seguimiento WHERE orden_id=NEW.orden_id AND usado_en IS NULL;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tr_fin_trayecto_visita AFTER UPDATE ON orders.visitas FOR EACH ROW EXECUTE FUNCTION geo.retirar_posiciones_visita();

-- Código válido para cada trayecto, también en una visita de continuación.
CREATE OR REPLACE FUNCTION orders.verificar_llegada(p_orden BIGINT,p_codigo TEXT) RETURNS BOOLEAN AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden); v_a orders.atenciones;
BEGIN
    IF v_o.tecnico_id IS DISTINCT FROM orders.usuario_actual() THEN
      RAISE EXCEPTION 'Solo el técnico asignado puede confirmar el encuentro.' USING ERRCODE='42501'; END IF;
    SELECT * INTO v_a FROM orders.atenciones WHERE orden_id=p_orden;
    IF v_a.llegada_verificada_en IS NOT NULL AND NOT geo.orden_en_trayecto(p_orden) THEN RETURN TRUE; END IF;
    IF NOT geo.orden_en_trayecto(p_orden) OR v_a.codigo_hash IS NULL OR v_a.codigo_expira<=clock_timestamp() OR v_a.intentos_codigo>=5 THEN RETURN FALSE; END IF;
    UPDATE orders.atenciones SET intentos_codigo=intentos_codigo+1 WHERE orden_id=p_orden;
    IF p_codigo IS NULL OR encode(digest(p_codigo,'sha256'),'hex')<>v_a.codigo_hash THEN RETURN FALSE; END IF;
    UPDATE orders.atenciones SET llegada_verificada_en=clock_timestamp(),codigo_hash=NULL,codigo_expira=NULL WHERE orden_id=p_orden;
    IF v_o.estado='en_camino' THEN UPDATE orders.ordenes_servicio SET estado='en_diagnostico' WHERE id=p_orden; END IF;
    PERFORM orders.registrar_evento_atencion(p_orden,'llegada','El encuentro de la visita fue confirmado con el código del cliente.');
    RETURN TRUE;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION orders.codigo_aleatorio_llegada() RETURNS TEXT AS $$
DECLARE b BYTEA; n BIGINT;
BEGIN
    LOOP
      b:=gen_random_bytes(4);
      n:=get_byte(b,0)::bigint*16777216+get_byte(b,1)*65536+get_byte(b,2)*256+get_byte(b,3);
      EXIT WHEN n<4200000000;
    END LOOP;
    RETURN lpad((n%100000000)::text,8,'0');
END $$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION orders.emitir_codigo_llegada(p_orden BIGINT) RETURNS TEXT AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden); v_a orders.atenciones; v_codigo TEXT;
BEGIN
    IF v_o.cliente_id<>orders.usuario_actual() OR NOT geo.orden_en_trayecto(p_orden) THEN
      RAISE EXCEPTION 'Solo el cliente de una visita en camino puede emitir el código.' USING ERRCODE='42501'; END IF;
    SELECT * INTO v_a FROM orders.atenciones WHERE orden_id=p_orden;
    IF v_a.codigo_emitido>clock_timestamp()-interval '60 seconds' THEN
      RAISE EXCEPTION 'Espera un minuto antes de generar otro código.' USING ERRCODE='P0409'; END IF;
    IF v_a.codigo_dia=(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date AND v_a.codigos_dia>=5 THEN
      RAISE EXCEPTION 'Alcanzaste cinco códigos por día. Contacta a coordinación.' USING ERRCODE='P0409'; END IF;
    v_codigo:=orders.codigo_aleatorio_llegada();
    UPDATE orders.atenciones SET codigo_hash=encode(digest(v_codigo,'sha256'),'hex'),codigo_expira=clock_timestamp()+interval '10 minutes',
      codigo_emitido=clock_timestamp(),intentos_codigo=0,codigo_dia=(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date,
      codigos_dia=CASE WHEN codigo_dia=(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date THEN codigos_dia+1 ELSE 1 END WHERE orden_id=p_orden;
    RETURN v_codigo;
END $$ LANGUAGE plpgsql;

ALTER FUNCTION geo.reportar_posicion_sesion(UUID,DOUBLE PRECISION,DOUBLE PRECISION,REAL,TIMESTAMPTZ) RENAME TO reportar_posicion_sesion_base_v34;
CREATE FUNCTION geo.reportar_posicion_sesion(p_sesion UUID,p_lat DOUBLE PRECISION,p_lng DOUBLE PRECISION,p_precision REAL,p_capturado TIMESTAMPTZ)
RETURNS BOOLEAN AS $$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM geo.sesiones_seguimiento s WHERE s.id=p_sesion AND s.tecnico_id=orders.usuario_actual()
      AND (s.visita_id IS NULL OR EXISTS(SELECT 1 FROM orders.visitas v WHERE v.id=s.visita_id AND v.estado='en_camino'))) THEN
      RAISE EXCEPTION 'La sesión pertenece a otro trayecto o ya terminó.' USING ERRCODE='P0424'; END IF;
    RETURN geo.reportar_posicion_sesion_base_v34(p_sesion,p_lat,p_lng,p_precision,p_capturado);
END $$ LANGUAGE plpgsql;
ALTER FUNCTION geo.reportar_posicion_sesion_cliente(UUID,DOUBLE PRECISION,DOUBLE PRECISION,REAL,TIMESTAMPTZ) RENAME TO reportar_posicion_sesion_cliente_base_v34;
CREATE FUNCTION geo.reportar_posicion_sesion_cliente(p_sesion UUID,p_lat DOUBLE PRECISION,p_lng DOUBLE PRECISION,p_precision REAL,p_capturado TIMESTAMPTZ)
RETURNS BOOLEAN AS $$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM geo.sesiones_gps_cliente s WHERE s.id=p_sesion AND s.cliente_id=orders.usuario_actual()
      AND (s.visita_id IS NULL OR EXISTS(SELECT 1 FROM orders.visitas v WHERE v.id=s.visita_id AND v.estado='en_camino'))) THEN
      RAISE EXCEPTION 'La sesión pertenece a otro trayecto o ya terminó.' USING ERRCODE='P0424'; END IF;
    RETURN geo.reportar_posicion_sesion_cliente_base_v34(p_sesion,p_lat,p_lng,p_precision,p_capturado);
END $$ LANGUAGE plpgsql;
