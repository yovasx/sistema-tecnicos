-- Prevalidaciones comunes: no registrar envíos compatibles si ya se sabe que no lo son.
CREATE FUNCTION orders.tecnico_compatible(p_orden BIGINT,p_tecnico BIGINT) RETURNS BOOLEAN AS $$
    SELECT EXISTS(SELECT 1 FROM orders.ordenes_servicio o
      JOIN orders.categorias_servicio c ON c.id=o.categoria_id AND c.activa
      JOIN identity.usuarios cliente ON cliente.id=o.cliente_id AND cliente.activo AND cliente.eliminado_en IS NULL
      JOIN identity.usuarios u ON u.id=p_tecnico AND u.activo AND u.eliminado_en IS NULL
      JOIN identity.perfiles_tecnico p ON p.usuario_id=u.id AND p.estado_validacion='aprobado'
      WHERE o.id=p_orden
      AND EXISTS(SELECT 1 FROM identity.tecnico_especialidades WHERE tecnico_id=p_tecnico AND categoria_id=o.categoria_id)
      AND EXISTS(SELECT 1 FROM geo.zonas_cobertura WHERE tecnico_id=p_tecnico AND activo
        AND ST_Covers(poligono::geometry,o.ubicacion_cliente::geometry)));
$$ LANGUAGE sql STABLE;
ALTER FUNCTION orders.tomar_servicio(BIGINT) RENAME TO tomar_servicio_base_v31;
CREATE FUNCTION orders.tomar_servicio(p_orden BIGINT) RETURNS BOOLEAN AS $$
DECLARE v_t BIGINT:=identity.tecnico_operativo();
BEGIN
    IF EXISTS(SELECT 1 FROM orders.ordenes_servicio WHERE id=p_orden AND tecnico_id=v_t) THEN RETURN TRUE; END IF;
    IF NOT orders.tecnico_compatible(p_orden,v_t) OR NOT orders.tecnico_sin_ocupacion(v_t) THEN RETURN FALSE; END IF;
    RETURN orders.tomar_servicio_base_v31(p_orden);
END $$ LANGUAGE plpgsql;
ALTER FUNCTION orders.proponer_visita(BIGINT,BIGINT,BIGINT,TIMESTAMPTZ,TIMESTAMPTZ,TEXT) RENAME TO proponer_visita_base_v32;
CREATE FUNCTION orders.proponer_visita(p_orden BIGINT,p_tecnico BIGINT,p_revision BIGINT,p_inicio TIMESTAMPTZ,p_fin TIMESTAMPTZ,p_motivo TEXT)
RETURNS BIGINT AS $$
BEGIN
    PERFORM orders.exigir_coordinacion();
    -- Rechazar antes de tomar dos perfiles distintos y evitar inversión de locks.
    IF EXISTS(SELECT 1 FROM orders.ordenes_servicio WHERE id=p_orden AND tecnico_id IS NOT NULL AND tecnico_id<>p_tecnico)
      OR NOT orders.tecnico_compatible(p_orden,p_tecnico) THEN
      RAISE EXCEPTION 'El técnico no es compatible o la orden conserva otro responsable.' USING ERRCODE='P0409'; END IF;
    PERFORM set_config('app.motivo_agenda',p_motivo,true);
    RETURN orders.proponer_visita_base_v32(p_orden,p_tecnico,p_revision,p_inicio,p_fin,p_motivo);
END $$ LANGUAGE plpgsql;

ALTER FUNCTION orders.cerrar_sin_reparacion(BIGINT,BIGINT,TEXT,TEXT) RENAME TO cerrar_sin_reparacion_base_v33;
CREATE FUNCTION orders.cerrar_sin_reparacion(p_orden BIGINT,p_revision BIGINT,p_resultado TEXT,p_motivo TEXT) RETURNS VOID AS $$
BEGIN
    PERFORM orders.exigir_coordinacion();
    PERFORM orders.bloquear_atencion(p_orden,p_revision);
    IF p_resultado='cliente_ausente' AND NOT EXISTS(SELECT 1 FROM orders.eventos_atencion
      WHERE orden_id=p_orden AND accion='cliente_ausente') THEN
      RAISE EXCEPTION 'El técnico debe registrar primero la ausencia del cliente durante la visita.' USING ERRCODE='P0409'; END IF;
    IF p_resultado IN ('no_reparable','sin_falla') AND (SELECT resultado FROM orders.diagnosticos
      WHERE orden_id=p_orden ORDER BY id DESC LIMIT 1) IS DISTINCT FROM p_resultado THEN
      RAISE EXCEPTION 'El último diagnóstico no respalda ese resultado de cierre.' USING ERRCODE='P0409'; END IF;
    PERFORM orders.cerrar_sin_reparacion_base_v33(p_orden,p_revision,p_resultado,p_motivo);
END $$ LANGUAGE plpgsql;

ALTER FUNCTION orders.gestionar_incidencia(BIGINT,BIGINT,TEXT,TEXT,TIMESTAMPTZ) RENAME TO gestionar_incidencia_base_v32;
CREATE FUNCTION orders.gestionar_incidencia(p_orden BIGINT,p_revision BIGINT,p_accion TEXT,p_motivo TEXT,p_fecha TIMESTAMPTZ)
RETURNS VOID AS $$
DECLARE v_o orders.ordenes_servicio:=orders.bloquear_atencion(p_orden,p_revision);
BEGIN
    IF p_accion='cliente_ausente' AND v_o.estado<>'en_camino' AND geo.orden_en_trayecto(p_orden) THEN
      IF v_o.tecnico_id IS DISTINCT FROM orders.usuario_actual() THEN
        RAISE EXCEPTION 'Solo el técnico de la visita puede registrar la ausencia.' USING ERRCODE='42501'; END IF;
      IF p_motivo IS NULL OR length(btrim(p_motivo)) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Describe la ausencia del cliente.'; END IF;
      UPDATE orders.atenciones SET incidencia='cliente_ausente: '||btrim(p_motivo) WHERE orden_id=p_orden;
      PERFORM orders.registrar_evento_atencion(p_orden,p_accion,p_motivo);
    ELSE PERFORM orders.gestionar_incidencia_base_v32(p_orden,p_revision,p_accion,p_motivo,p_fecha); END IF;
END $$ LANGUAGE plpgsql;
