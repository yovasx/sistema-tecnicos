package com.tecnicos.tecnicos_backend.admin.api;

import com.jayway.jsonpath.JsonPath;
import com.tecnicos.tecnicos_backend.shared.mail.ServicioEmail;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.*;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class DemostracionLocalTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired jakarta.persistence.EntityManager entidades;
    @MockitoBean ServicioEmail correo;
    static final String CLIENTE="maria.quispe@ejemplo.bo", TECNICO="diego.vargas@ejemplo.bo", ADMIN="admin@fixly.bo";
    String token(String email) throws Exception {
        return leer(mvc.perform(post("/api/auth/login").contentType("application/json")
            .content("{\"email\":\""+email+"\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isOk()).andReturn(),"$.token");
    }
    <T> T leer(MvcResult r,String ruta) throws Exception {
        return JsonPath.read(r.getResponse().getContentAsString(StandardCharsets.UTF_8),ruta);
    }
    long id(String email) { return jdbc.queryForObject("SELECT id FROM identity.usuarios WHERE email=?",Long.class,email); }
    ResultActions crear(String token,String clave,String tipo,Long orden) throws Exception {
        return mvc.perform(post("/api/gestiones").header("Authorization","Bearer "+token).contentType("application/json")
            .content("{\"clave\":\""+clave+"\",\"tipo\":\""+tipo+"\",\"orden\":"+orden+",\"motivo\":\"Solicitud real de prueba con suficiente detalle.\"}"));
    }
    ResultActions responder(String token,long gestion,long revision,String estado) throws Exception {
        return mvc.perform(post("/api/admin/gestiones/"+gestion+"/responder")
            .header("Authorization","Bearer "+token).contentType("application/json")
            .content("{\"revision\":"+revision+",\"estado\":\""+estado+"\",\"respuesta\":\"Se revisó el caso y se informó el siguiente paso.\"}"));
    }
    long orden(String estado) {
        return jdbc.queryForObject("""
            INSERT INTO orders.ordenes_servicio(cliente_id,tecnico_id,categoria_id,descripcion_falla,
                ubicacion_cliente,direccion_referencia,estado)
            VALUES(?,?,(SELECT id FROM orders.categorias_servicio WHERE activa ORDER BY id LIMIT 1),
                'Fixture de gestiones y calificaciones',
                ST_SetSRID(ST_MakePoint(-68.13,-16.5),4326)::geography,
                'Referencia de prueba',?::orders.estado_orden) RETURNING id
            """,Long.class,id(CLIENTE),id(TECNICO),estado);
    }

    @Test void gestion_idempotente_privada_y_con_historial_de_respuestas() throws Exception {
        String cliente=token(CLIENTE),admin=token(ADMIN),clave=UUID.randomUUID().toString();
        long gestion=((Number)leer(crear(cliente,clave,"ayuda",null).andExpect(status().isOk()).andReturn(),"$.id")).longValue();
        crear(cliente,clave,"ayuda",null).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(gestion));
        mvc.perform(get("/api/gestiones").header("Authorization","Bearer "+token("jorge.mamani@ejemplo.bo")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(0));
        responder(admin,gestion,0,"en_revision").andExpect(status().isOk());
        responder(admin,gestion,1,"resuelta").andExpect(status().isOk());
        mvc.perform(get("/api/gestiones").header("Authorization","Bearer "+cliente))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(jsonPath("$.elementos[0].estado").value("resuelta"))
            .andExpect(jsonPath("$.elementos[0].eventos.length()").value(3));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notification.notificaciones WHERE usuario_id=? AND mensaje LIKE ?",
            Long.class,id(CLIENTE),"%gestión #"+gestion+"%")).isEqualTo(2);
    }
    @Test void no_se_responde_desde_cliente_ni_sin_autenticacion() throws Exception {
        String cliente=token(CLIENTE);
        long gestion=((Number)leer(crear(cliente,UUID.randomUUID().toString(),"ayuda",null)
            .andExpect(status().isOk()).andReturn(),"$.id")).longValue();
        responder(cliente,gestion,0,"resuelta").andExpect(status().isForbidden());
        mvc.perform(get("/api/gestiones")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/gestiones").header("Authorization","Bearer "+cliente)).andExpect(status().isForbidden());
    }
    @Test void detecta_respuesta_administrativa_con_revision_antigua() throws Exception {
        String admin=token(ADMIN);
        long gestion=((Number)leer(crear(token(CLIENTE),UUID.randomUUID().toString(),"ayuda",null)
            .andExpect(status().isOk()).andReturn(),"$.id")).longValue();
        responder(admin,gestion,0,"en_revision").andExpect(status().isOk());
        responder(admin,gestion,0,"resuelta").andExpect(status().isConflict());
    }
    @Test void relevo_conserva_responsable_y_no_crea_otra_orden() throws Exception {
        long orden=orden("solicitado");
        long total=jdbc.queryForObject("SELECT count(*) FROM orders.ordenes_servicio",Long.class);
        crear(token(TECNICO),UUID.randomUUID().toString(),"relevo",orden).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT tecnico_id FROM orders.ordenes_servicio WHERE id=?",Long.class,orden)).isEqualTo(id(TECNICO));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.ordenes_servicio",Long.class)).isEqualTo(total);
    }
    @Test void reincidencia_solo_de_servicio_finalizado_y_no_reabre() throws Exception {
        long orden=orden("finalizado");
        crear(token(CLIENTE),UUID.randomUUID().toString(),"reincidencia",orden).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT estado::text FROM orders.ordenes_servicio WHERE id=?",String.class,orden)).isEqualTo("finalizado");
    }
    @Test void tercero_no_puede_registrar_gestion_de_otra_orden() throws Exception {
        crear(token("jorge.mamani@ejemplo.bo"),UUID.randomUUID().toString(),"ayuda",orden("solicitado"))
            .andExpect(status().isNotFound());
    }
    @Test void reporte_de_comentario_no_altera_calificacion_y_distribucion_es_real() throws Exception {
        long orden=orden("finalizado");
        mvc.perform(post("/api/ordenes/"+orden+"/calificacion").header("Authorization","Bearer "+token(CLIENTE))
            .contentType("application/json").content("{\"puntaje\":4,\"comentario\":\"Atención registrada para revisión.\"}"))
            .andExpect(status().isCreated());
        crear(token(TECNICO),UUID.randomUUID().toString(),"comentario",orden).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT puntaje FROM reputation.calificaciones WHERE orden_id=?",Integer.class,orden)).isEqualTo(4);
        mvc.perform(get("/api/perfil/reputacion").header("Authorization","Bearer "+token(TECNICO)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.distribucion.length()").value(5))
            .andExpect(jsonPath("$.distribucion[1].estrellas").value(4));
    }
    @Test void cierre_global_revoca_tokens_y_no_borra_datos() throws Exception {
        String primero=token(CLIENTE),segundo=token(CLIENTE);
        mvc.perform(post("/api/perfil/sesiones/cerrar").header("Authorization","Bearer "+primero)).andExpect(status().isNoContent());
        for(String antiguo:new String[]{primero,segundo})
            mvc.perform(get("/api/auth/me").header("Authorization","Bearer "+antiguo)).andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("SELECT activo FROM identity.usuarios WHERE id=?",Boolean.class,id(CLIENTE))).isTrue();
        entidades.clear();
        mvc.perform(get("/api/auth/me").header("Authorization","Bearer "+token(CLIENTE))).andExpect(status().isOk());
    }
    @Test void lectura_en_lote_no_alcanza_avisos_posteriores_ni_otra_cuenta() throws Exception {
        String cliente=token(CLIENTE);
        long hasta=jdbc.queryForObject("INSERT INTO notification.notificaciones(usuario_id,tipo,mensaje) VALUES(?,'sistema','Aviso previo') RETURNING id",Long.class,id(CLIENTE));
        long posterior=jdbc.queryForObject("INSERT INTO notification.notificaciones(usuario_id,tipo,mensaje) VALUES(?,'sistema','Aviso posterior') RETURNING id",Long.class,id(CLIENTE));
        long ajena=jdbc.queryForObject("INSERT INTO notification.notificaciones(usuario_id,tipo,mensaje) VALUES(?,'sistema','Aviso ajeno') RETURNING id",Long.class,id(TECNICO));
        mvc.perform(patch("/api/notificaciones/leer-hasta").header("Authorization","Bearer "+cliente)
            .contentType("application/json").content("{\"hasta\":"+hasta+"}")).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT leido FROM notification.notificaciones WHERE id=?",Boolean.class,hasta)).isTrue();
        for(long pendiente:new long[]{posterior,ajena})
            assertThat(jdbc.queryForObject("SELECT leido FROM notification.notificaciones WHERE id=?",Boolean.class,pendiente)).isFalse();
    }
    @Test void endpoints_heredados_retirados_incluso_para_admin() throws Exception {
        String admin=token(ADMIN);
        for(String ruta:new String[]{"/api/admin/mapa","/api/admin/moderacion","/api/admin/liquidaciones"})
            mvc.perform(get(ruta).header("Authorization","Bearer "+admin)).andExpect(status().isNotFound());
    }
    @Test void rango_csv_es_de_366_dias_inclusivos() throws Exception {
        String admin=token(ADMIN);
        mvc.perform(get("/api/admin/reportes/ordenes.csv").param("desde","2024-01-01").param("hasta","2024-12-31")
            .header("Authorization","Bearer "+admin)).andExpect(status().isOk());
        mvc.perform(get("/api/admin/reportes/ordenes.csv").param("desde","2024-01-01").param("hasta","2025-01-01")
            .header("Authorization","Bearer "+admin)).andExpect(status().isBadRequest());
    }
    @Test void cambio_correo_con_codigo_smtp_conserva_id_y_revoca_sesion() throws Exception {
        String previo=token(CLIENTE),nuevo="correo-"+UUID.randomUUID()+"@ejemplo.bo";
        long usuario=id(CLIENTE);
        var r=mvc.perform(post("/api/perfil/correo/solicitar").header("Authorization","Bearer "+previo)
            .contentType("application/json").content("{\"nuevo\":\""+nuevo+"\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isOk()).andReturn();
        String solicitud=leer(r,"$.solicitud");
        var codigo=ArgumentCaptor.forClass(String.class);
        verify(correo).enviarCambioCorreo(eq(nuevo),codigo.capture());
        assertThat(r.getResponse().getContentAsString()).doesNotContain(codigo.getValue());
        assertThat(jdbc.queryForObject("SELECT email FROM identity.usuarios WHERE id=?",String.class,usuario)).isEqualTo(CLIENTE);
        mvc.perform(post("/api/perfil/correo/confirmar").header("Authorization","Bearer "+previo)
            .contentType("application/json").content("{\"solicitud\":\""+solicitud+"\",\"codigo\":\""+codigo.getValue()+"\"}"))
            .andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT email FROM identity.usuarios WHERE id=?",String.class,usuario)).isEqualTo(nuevo);
        mvc.perform(get("/api/auth/me").header("Authorization","Bearer "+previo)).andExpect(status().isUnauthorized());
        entidades.clear();
        mvc.perform(get("/api/auth/me").header("Authorization","Bearer "+token(nuevo)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(usuario));
    }
    @Test void codigo_incorrecto_persiste_intento_y_no_cambia_correo() throws Exception {
        String cliente=token(CLIENTE),nuevo="correo-"+UUID.randomUUID()+"@ejemplo.bo";
        String solicitud=leer(mvc.perform(post("/api/perfil/correo/solicitar").header("Authorization","Bearer "+cliente)
            .contentType("application/json").content("{\"nuevo\":\""+nuevo+"\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isOk()).andReturn(),"$.solicitud");
        var codigo=ArgumentCaptor.forClass(String.class);
        verify(correo).enviarCambioCorreo(eq(nuevo),codigo.capture());
        String invalido=codigo.getValue().equals("000000")?"111111":"000000";
        mvc.perform(post("/api/perfil/correo/confirmar").header("Authorization","Bearer "+cliente)
            .contentType("application/json").content("{\"solicitud\":\""+solicitud+"\",\"codigo\":\""+invalido+"\"}"))
            .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT intentos FROM identity.cambios_correo WHERE id=?",Integer.class,UUID.fromString(solicitud))).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT email FROM identity.usuarios WHERE id=?",String.class,id(CLIENTE))).isEqualTo(CLIENTE);
    }
    @Test void correo_demasiado_largo_se_rechaza_antes_de_enviar_codigo() throws Exception {
        String nuevo="persona@"+"dominio.".repeat(20)+"bo";
        mvc.perform(post("/api/perfil/correo/solicitar").header("Authorization","Bearer "+token(CLIENTE))
            .contentType("application/json").content("{\"nuevo\":\""+nuevo+"\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isBadRequest());
        verify(correo,never()).enviarCambioCorreo(anyString(),anyString());
    }
    @Test void smtp_fallido_conserva_limite_sin_cambiar_correo() throws Exception {
        doThrow(new IllegalStateException("SMTP no disponible")).when(correo).enviarCambioCorreo(anyString(),anyString());
        mvc.perform(post("/api/perfil/correo/solicitar").header("Authorization","Bearer "+token(CLIENTE))
            .contentType("application/json").content("{\"nuevo\":\"nuevo-prueba@ejemplo.bo\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isServiceUnavailable());
        assertThat(jdbc.queryForObject("SELECT consumido FROM identity.cambios_correo WHERE usuario_id=? ORDER BY creado_en DESC LIMIT 1",
            Boolean.class,id(CLIENTE))).isTrue();
        assertThat(jdbc.queryForObject("SELECT email FROM identity.usuarios WHERE id=?",String.class,id(CLIENTE))).isEqualTo(CLIENTE);
    }
}
