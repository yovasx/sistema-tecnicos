-- No avisar al personal de pedidos que la aceptación rechazaría por categoría
-- desactivada, cliente inactivo o reserva pendiente. Se conservan cupos,
-- intentos, orden de candidatos y auditoría de V31, y la ocupación por visita.
CREATE OR REPLACE FUNCTION orders.generar_ofertas(p_orden BIGINT,p_limite INT DEFAULT 6,p_minutos INT DEFAULT 2)
RETURNS INT AS $$
DECLARE v_o orders.ordenes_servicio;
BEGIN
    IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 20 OR p_minutos IS NULL OR p_minutos NOT BETWEEN 1 AND 15 THEN
        RAISE EXCEPTION 'Los parámetros de asignación no son válidos.';
    END IF;
    SELECT * INTO v_o FROM orders.ordenes_servicio WHERE id=p_orden FOR UPDATE;
    IF NOT FOUND OR v_o.estado<>'solicitado' OR v_o.tecnico_id IS NOT NULL
        OR NOT EXISTS(SELECT 1 FROM orders.categorias_servicio WHERE id=v_o.categoria_id AND activa)
        OR NOT EXISTS(SELECT 1 FROM identity.usuarios WHERE id=v_o.cliente_id AND activo AND eliminado_en IS NULL)
        OR EXISTS(SELECT 1 FROM orders.visitas WHERE orden_id=p_orden AND estado IN ('propuesta','programada')) THEN
        RETURN 0;
    END IF;
    RETURN orders.generar_ofertas_base_v31(p_orden,p_limite,p_minutos);
END $$ LANGUAGE plpgsql;
