package com.tecnicos.tecnicos_backend.admin.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class RespaldosReportesTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired org.springframework.security.crypto.password.PasswordEncoder claves;
    String login(String email) throws Exception {
        var r=mvc.perform(post("/api/auth/login").contentType("application/json")
            .content("{\"email\":\""+email+"\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isOk()).andReturn();
        return JsonPath.read(r.getResponse().getContentAsString(),"$.token");
    }
    @Test void respaldo_exige_admin_y_confirmacion_sin_crear_archivos() throws Exception {
        mvc.perform(post("/api/admin/respaldos").contentType("application/json")
            .content("{\"passwordAdmin\":\"Fixly2026!\"}")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/admin/respaldos").header("Authorization","Bearer "+login("maria.quispe@ejemplo.bo"))
            .contentType("application/json").content("{\"passwordAdmin\":\"Fixly2026!\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/respaldos").header("Authorization","Bearer "+login("admin@fixly.bo"))
            .contentType("application/json").content("{\"passwordAdmin\":\"incorrecta\"}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.codigo").value("CONFIRMACION_INVALIDA"));
    }
    @Test void pdf_es_privado_valida_rango_y_se_puede_abrir() throws Exception {
        String token=login("admin@fixly.bo");
        mvc.perform(get("/api/admin/reportes/ordenes.pdf").param("desde","2026-12-01").param("hasta","2026-11-01")
            .header("Authorization","Bearer "+token)).andExpect(status().isBadRequest());
        var r=mvc.perform(get("/api/admin/reportes/ordenes.pdf").param("desde","2026-01-01").param("hasta","2026-12-31")
            .header("Authorization","Bearer "+token)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control","no-store"))
            .andExpect(content().contentType("application/pdf")).andReturn();
        try (var pdf=org.apache.pdfbox.Loader.loadPDF(r.getResponse().getContentAsByteArray())) {
            assertThat(pdf.getNumberOfPages()).isPositive();
            String texto=new org.apache.pdfbox.text.PDFTextStripper().getText(pdf);
            assertThat(texto).contains("Resumen operativo", "DEMO").doesNotContain("@","password");
        }
    }
    @Test void semillas_son_identificables_no_ocupan_tecnicos_ni_inventan_cotizaciones() {
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.ordenes_servicio WHERE es_demo",Long.class)).isEqualTo(60);
        assertThat(jdbc.queryForObject("""
            SELECT count(*) FROM orders.visitas v JOIN orders.ordenes_servicio o ON o.id=v.orden_id
            WHERE o.es_demo AND v.estado IN ('en_camino','en_atencion')
            """,Long.class)).isZero();
        assertThat(jdbc.queryForObject("""
            SELECT count(*) FROM billing.cotizaciones q JOIN orders.ordenes_servicio o ON o.id=q.orden_id WHERE o.es_demo
            """,Long.class)).isZero();
    }
    @Test void fallo_de_herramienta_se_audita_sin_exponer_conexion_y_limita_reintentos() {
        long actor=jdbc.queryForObject("SELECT id FROM identity.usuarios WHERE email='admin@fixly.bo'",Long.class);
        jdbc.update("DELETE FROM admin_svc.auditoria_respaldos WHERE actor_id=?",actor);
        var servicio=new com.tecnicos.tecnicos_backend.admin.application.RespaldosService(
            jdbc,claves,"jdbc:invalida","usuario-interno","secreto-interno");
        assertThat(org.assertj.core.api.Assertions.catchThrowable(() -> servicio.generar(actor,"Fixly2026!")))
            .isInstanceOf(com.tecnicos.tecnicos_backend.shared.web.ApiException.class)
            .hasMessageContaining("No pudimos generar").hasMessageNotContaining("secreto-interno");
        assertThat(jdbc.queryForObject("""
            SELECT resultado FROM admin_svc.auditoria_respaldos WHERE actor_id=? ORDER BY id DESC LIMIT 1
            """,String.class,actor)).isEqualTo("fallido");
        assertThat(org.assertj.core.api.Assertions.catchThrowable(() -> servicio.generar(actor,"Fixly2026!")))
            .hasMessageContaining("Espera un minuto");
    }
}
