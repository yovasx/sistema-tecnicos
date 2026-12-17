-- Snapshots explícitamente ficticios para gráficos/reportes, no evidencia de prestación.
-- No se inventan GPS, documentos, precios aceptados, firmas ni transiciones retrospectivas.
ALTER TABLE orders.ordenes_servicio ADD COLUMN es_demo BOOLEAN NOT NULL DEFAULT FALSE;
DO $$
DECLARE v_cliente BIGINT; v_tecnico BIGINT; v_categoria INT; v_orden BIGINT;
 v_fecha TIMESTAMPTZ; v_i INT; v_finalizada BOOLEAN;
BEGIN
 SELECT u.id INTO v_tecnico FROM identity.usuarios u JOIN admin_svc.cuentas_demo d ON d.usuario_id=u.id
 WHERE u.email='pablo@demo.fixly.invalid';
 IF v_tecnico IS NULL THEN RETURN; END IF;
 FOR v_i IN 1..60 LOOP
   SELECT u.id INTO v_cliente FROM identity.usuarios u JOIN admin_svc.cuentas_demo d ON d.usuario_id=u.id
   WHERE u.email IN ('ana@demo.fixly.invalid','luis@demo.fixly.invalid','taller@demo.fixly.invalid','oficina@demo.fixly.invalid')
   ORDER BY u.id OFFSET (v_i%4) LIMIT 1;
   IF v_cliente IS NULL THEN CONTINUE; END IF;
   SELECT id INTO v_categoria FROM orders.categorias_servicio WHERE nombre=
     CASE WHEN v_i%2=0 THEN 'Plomería' ELSE 'Electricidad' END;
   v_fecha:=date_trunc('day',clock_timestamp() AT TIME ZONE 'America/La_Paz') AT TIME ZONE 'America/La_Paz'
      -make_interval(days=>1+(v_i%28))+interval '10 hours';
   v_finalizada:=v_i%4<>0;
   INSERT INTO orders.ordenes_servicio(cliente_id,tecnico_id,categoria_id,descripcion_falla,
    ubicacion_cliente,direccion_referencia,estado,creado_en,asignado_en,llegada_en,finalizado_en,
    cancelado_por,cancelado_en,motivo_cancelacion,tarifa_urgencia,es_demo)
   VALUES(v_cliente,CASE WHEN v_finalizada THEN v_tecnico END,v_categoria,
    '[DEMO FICTICIA] Caso histórico '||v_i||'. Snapshot de demostración; no acredita un servicio real.',
    ST_SetSRID(ST_MakePoint(-68.135,-16.50),4326)::geography,
    'DEMO: referencia ficticia, no acudir a este punto.',
    CASE WHEN v_finalizada THEN 'finalizado'::orders.estado_orden ELSE 'cancelado'::orders.estado_orden END,
    v_fecha,CASE WHEN v_finalizada THEN v_fecha+interval '10 minutes' END,
    CASE WHEN v_finalizada THEN v_fecha+interval '30 minutes' END,
    CASE WHEN v_finalizada THEN v_fecha+interval '1 hour' END,
    CASE WHEN NOT v_finalizada THEN v_cliente END,
    CASE WHEN NOT v_finalizada THEN v_fecha+interval '15 minutes' END,
    CASE WHEN NOT v_finalizada THEN 'DEMO: cancelación ficticia antes de asignar.' END,
    v_i%5=0,TRUE) RETURNING id INTO v_orden;
   UPDATE orders.busquedas_servicio SET estado=CASE WHEN v_finalizada THEN 'asignada' ELSE 'cancelada' END,
     hasta=v_fecha WHERE orden_id=v_orden;
   IF v_finalizada THEN
     UPDATE orders.atenciones SET resultado_cierre='sin_falla' WHERE orden_id=v_orden;
     INSERT INTO orders.visitas(orden_id,tecnico_id,tipo,estado,trayecto_en,llegada_en,terminada_en,motivo,resultado)
     VALUES(v_orden,v_tecnico,'inicial','terminada',v_fecha+interval '10 minutes',
       v_fecha+interval '30 minutes',v_fecha+interval '1 hour',
       'DEMO: tiempos sintéticos, no medición real.','DEMO: comprobación ficticia sin falla; sin cobro ni cotización.');
   END IF;
 END LOOP;
END $$;
