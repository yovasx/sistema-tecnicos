package com.tecnicos.tecnicos_backend.orders.application;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import static org.assertj.core.api.Assertions.assertThat;

class RenderizadorInformeServicioTest {
    private final ObjectMapper json = new ObjectMapper();
    private final RenderizadorInformeServicio renderizador = new RenderizadorInformeServicio();

    @Test void presenta_snapshot_escapado_en_bolivia_con_importe_y_estado_legibles() {
        String html = renderizador.renderizar(json.readTree("""
            {"orden":42,"estado":"en_reparacion","descripcion":"<script>alert('x')</script>",
             "creada":"2026-12-15T01:00:00Z","autorizadoBOB":123.5}
            """), json.readTree("""
            {"visitas":[],"diagnosticos":[],"entregas":[{"version":1,"conformidad":"observado"}]}
            """), 2, false, OffsetDateTime.parse("2026-12-15T01:00:00Z"));
        assertThat(html).contains("PROVISIONAL", "Versión 2", "14/12/2026 21:00 (Bolivia)",
            "123.50 BOB", "En reparación", "Entrega observada", "No registrado",
            "&lt;script&gt;", "No es factura fiscal", "@media print");
        assertThat(html).doesNotContain("<script>", ">en_reparacion<");
    }

    @Test void distingue_cierre_final_sin_fabricar_importes() {
        String html = renderizador.renderizar(json.readTree("{\"estado\":\"cancelado\"}"),
            json.readTree("{\"visitas\":[],\"diagnosticos\":[],\"entregas\":[]}"),
            1, true, OffsetDateTime.parse("2026-12-15T01:00:00Z"));
        assertThat(html).contains("Informe final · Servicio cerrado", "Cancelado", "No registrado");
        assertThat(html).doesNotContain("PROVISIONAL", "0.00 BOB");
    }
}
