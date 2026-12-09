package com.tecnicos.tecnicos_backend.reputation.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ReputacionControllerTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    static final String CLIENTE="maria.quispe@ejemplo.bo";
    static final String TECNICO="diego.vargas@ejemplo.bo";
    static final String OTRO="jorge.mamani@ejemplo.bo";

    String login(String email) throws Exception {
        var r=mvc.perform(post("/api/auth/login").contentType("application/json")
            .content("{\"email\":\""+email+"\",\"password\":\"Fixly2026!\"}"))
            .andExpect(status().isOk()).andReturn();
        return JsonPath.read(r.getResponse().getContentAsString(StandardCharsets.UTF_8),"$.token");
    }

    long id(String email) {
        return jdbc.queryForObject("SELECT id FROM identity.usuarios WHERE email=?",Long.class,email);
    }

    /** Fixture transaccional: el E2E recorre además la atención y conformidad reales. */
    long orden(long cliente,long tecnico,String estado) {
        int categoria=jdbc.queryForObject(
            "SELECT id FROM orders.categorias_servicio WHERE activa ORDER BY id LIMIT 1",Integer.class);
        return jdbc.queryForObject("""
            INSERT INTO orders.ordenes_servicio(cliente_id,tecnico_id,categoria_id,descripcion_falla,
                ubicacion_cliente,direccion_referencia,estado,asignado_en,finalizado_en)
            VALUES(?,?,?,'Falla de prueba para calificar',
                ST_SetSRID(ST_MakePoint(-68.13,-16.5),4326)::geography,
                'Av. Arce 1234, Sopocachi',?::orders.estado_orden,now(),
                CASE WHEN ?='finalizado' THEN now() END)
            RETURNING id
            """,Long.class,cliente,tecnico,categoria,estado,estado);
    }

    ResultActions calificar(String token,long orden,int puntaje,String comentario) throws Exception {
        return mvc.perform(post("/api/ordenes/"+orden+"/calificacion")
            .header("Authorization","Bearer "+token).contentType("application/json")
            .content("{\"puntaje\":"+puntaje+",\"comentario\":\""+comentario+"\"}"));
    }

    @Test void el_cliente_califica_al_tecnico_y_se_ve_en_su_resumen() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"finalizado");
        String token=login(CLIENTE);
        calificar(token,orden,5,"Llegó a tiempo y resolvió todo.")
            .andExpect(status().isCreated()).andExpect(jsonPath("$.puntaje").value(5));
        mvc.perform(get("/api/perfil/reputacion").header("Authorization","Bearer "+login(TECNICO)))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(jsonPath("$.promedio").isNumber())
            .andExpect(jsonPath("$.total").isNumber())
            .andExpect(jsonPath("$.ordenesFinalizadas").isNumber())
            .andExpect(jsonPath("$.recibidas[0].comentario").value("Llegó a tiempo y resolvió todo."))
            .andExpect(jsonPath("$.recibidas[0].categoria").isNotEmpty());
        // El detalle le dice al cliente que ya calificó esa orden.
        mvc.perform(get("/api/ordenes/"+orden).header("Authorization","Bearer "+token))
            .andExpect(status().isOk()).andExpect(jsonPath("$.miCalificacion").value(5));
    }

    @Test void el_tecnico_califica_al_cliente() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"finalizado");
        mvc.perform(post("/api/tecnicos/ordenes/"+orden+"/calificacion")
                .header("Authorization","Bearer "+login(TECNICO)).contentType("application/json")
                .content("{\"puntaje\":4,\"comentario\":\"Dirección correcta.\"}"))
            .andExpect(status().isCreated());
        mvc.perform(get("/api/perfil/reputacion").header("Authorization","Bearer "+login(CLIENTE)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promedio").isNumber())
            .andExpect(jsonPath("$.total").isNumber())
            .andExpect(jsonPath("$.recibidas[0].comentario").value("Dirección correcta."));
    }

    @Test void una_sola_calificacion_por_orden_y_calificador() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"finalizado");
        String token=login(CLIENTE);
        calificar(token,orden,5,"Primera").andExpect(status().isCreated());
        calificar(token,orden,1,"Segunda").andExpect(status().isConflict());
    }

    @Test void no_califica_ordenes_que_no_estan_finalizadas() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"en_camino");
        calificar(login(CLIENTE),orden,5,"Todavía no")
            .andExpect(status().isUnprocessableContent())
            .andExpect(jsonPath("$.codigo").value("CALIFICACION_NO_PERMITIDA"));
    }

    @Test void no_califica_ordenes_ajenas() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"finalizado");
        calificar(login(OTRO),orden,5,"No es mi orden").andExpect(status().isForbidden());
    }

    @Test void valida_la_puntuacion() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"finalizado");
        calificar(login(CLIENTE),orden,6,"Fuera de rango").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.campos[0].mensaje").value("La puntuación debe estar entre 1 y 5."));
    }

    @Test void anonimo_no_califica_ni_consulta() throws Exception {
        long orden=orden(id(CLIENTE),id(TECNICO),"finalizado");
        mvc.perform(post("/api/ordenes/"+orden+"/calificacion").contentType("application/json")
            .content("{\"puntaje\":5}")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/perfil/reputacion")).andExpect(status().isUnauthorized());
    }
    @Test void pendientes_solo_finalizadas_propias_y_resumen_cuenta_con_datos_reales() throws Exception {
        long propia=orden(id(CLIENTE),id(TECNICO),"finalizado");
        long enCurso=orden(id(CLIENTE),id(TECNICO),"en_camino");
        long ajena=orden(id(OTRO),id(TECNICO),"finalizado");
        String token=login(CLIENTE);
        mvc.perform(get("/api/perfil/calificaciones").header("Authorization","Bearer "+token))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(jsonPath("$.elementos[?(@.orden == "+propia+")]").isNotEmpty())
            .andExpect(jsonPath("$.elementos[?(@.orden == "+enCurso+")]").isEmpty())
            .andExpect(jsonPath("$.elementos[?(@.orden == "+ajena+")]").isEmpty())
            .andExpect(jsonPath("$.elementos[0].latitud").doesNotExist())
            .andExpect(jsonPath("$.elementos[0].email").doesNotExist())
            .andExpect(jsonPath("$.elementos[0].telefono").doesNotExist());
        long pendientes=jdbc.queryForObject("""
            SELECT count(*) FROM orders.ordenes_servicio o WHERE o.cliente_id=? AND o.tecnico_id IS NOT NULL
            AND o.estado='finalizado' AND NOT EXISTS(SELECT 1 FROM reputation.calificaciones c WHERE c.orden_id=o.id AND c.calificador_id=?)
            """,Long.class,id(CLIENTE),id(CLIENTE));
        mvc.perform(get("/api/perfil/reputacion").header("Authorization","Bearer "+token)).andExpect(status().isOk())
            .andExpect(jsonPath("$.pendientes").value(pendientes)).andExpect(jsonPath("$.emitidas").isNumber());
    }
    @Test void emitir_valoracion_la_quita_de_pendientes_y_separa_recibidas_de_emitidas() throws Exception {
        long o=orden(id(CLIENTE),id(TECNICO),"finalizado"); String c=login(CLIENTE),t=login(TECNICO);
        calificar(c,o,5,"Atención cuidadosa y clara.").andExpect(status().isCreated());
        mvc.perform(post("/api/tecnicos/ordenes/"+o+"/calificacion").header("Authorization","Bearer "+t)
            .contentType("application/json").content("{\"puntaje\":4,\"comentario\":\"Buena coordinación de la visita.\"}"))
            .andExpect(status().isCreated());
        mvc.perform(get("/api/perfil/calificaciones?tipo=pendientes").header("Authorization","Bearer "+c))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos[?(@.orden == "+o+")]").isEmpty());
        mvc.perform(get("/api/perfil/calificaciones?tipo=emitidas").header("Authorization","Bearer "+c))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos[?(@.orden == "+o+")].puntaje").value(org.hamcrest.Matchers.contains(5)))
            .andExpect(jsonPath("$.elementos[?(@.orden == "+o+")].comentario").value(org.hamcrest.Matchers.contains("Atención cuidadosa y clara.")));
        mvc.perform(get("/api/perfil/calificaciones?tipo=recibidas").header("Authorization","Bearer "+c))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos[?(@.orden == "+o+")].puntaje").value(org.hamcrest.Matchers.contains(4)))
            .andExpect(jsonPath("$.elementos[?(@.orden == "+o+")].comentario").value(org.hamcrest.Matchers.contains("Buena coordinación de la visita.")));
        mvc.perform(get("/api/perfil/calificaciones/orden/"+o).header("Authorization","Bearer "+c))
            .andExpect(status().isOk()).andExpect(jsonPath("$.permitida").value(false))
            .andExpect(jsonPath("$.puntaje").value(5)).andExpect(jsonPath("$.comentario").value("Atención cuidadosa y clara."));
        mvc.perform(get("/api/perfil/calificaciones/orden/"+o).header("Authorization","Bearer "+login(OTRO)))
            .andExpect(status().isNotFound());
    }
    @Test void empresa_califica_y_consulta_historial_propio() throws Exception {
        String email="contacto@ferreteria-lapaz.bo",token=login(email);
        long o=orden(id(email),id(TECNICO),"finalizado");
        mvc.perform(get("/api/perfil/calificaciones/orden/"+o).header("Authorization","Bearer "+token))
            .andExpect(status().isOk()).andExpect(jsonPath("$.permitida").value(true)).andExpect(jsonPath("$.puntaje").isEmpty());
        calificar(token,o,4,"Se atendió la instalación de la empresa.").andExpect(status().isCreated());
        mvc.perform(get("/api/perfil/calificaciones?tipo=emitidas").header("Authorization","Bearer "+token))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos[?(@.orden == "+o+")]").isNotEmpty());
        mvc.perform(get("/api/perfil/calificaciones?tipo=emitidas&usuario="+id(email)).header("Authorization","Bearer "+login(CLIENTE)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos[?(@.orden == "+o+")]").isEmpty());
    }
    @Test void consulta_no_habilita_calificar_antes_de_finalizar() throws Exception {
        long o=orden(id(CLIENTE),id(TECNICO),"en_camino");
        mvc.perform(get("/api/perfil/calificaciones/orden/"+o).header("Authorization","Bearer "+login(CLIENTE)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.permitida").value(false)).andExpect(jsonPath("$.puntaje").isEmpty());
    }
    @Test void calificaciones_valida_filtros_pagina_y_roles() throws Exception {
        String token=login(CLIENTE);
        for(String filtro:new String[]{"tipo=ajenas","pagina=-1","pagina=100001","tipo=recibidas%27%20OR%201=1"}) {
            mvc.perform(get("/api/perfil/calificaciones?"+filtro).header("Authorization","Bearer "+token)).andExpect(status().isBadRequest());
        }
        mvc.perform(get("/api/perfil/calificaciones")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/perfil/calificaciones/orden/1")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/perfil/calificaciones").header("Authorization","Bearer "+login("admin@fixly.bo"))).andExpect(status().isForbidden());
    }
    @Test void pagina_valoraciones_sin_omitir_ni_duplicar_y_sin_cambiar_comentarios() throws Exception {
        for(int i=0;i<25;i++) {
            long o=orden(id(CLIENTE),id(TECNICO),"finalizado");
            jdbc.update("INSERT INTO reputation.calificaciones(orden_id,calificador_id,calificado_id,puntaje,comentario) VALUES(?,?,?,5,?)",
                o,id(CLIENTE),id(TECNICO),"Historial privado "+i);
        }
        String token=login(CLIENTE);
        var primera=mvc.perform(get("/api/perfil/calificaciones?tipo=emitidas").header("Authorization","Bearer "+token))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos.length()").value(20)).andReturn();
        var segunda=mvc.perform(get("/api/perfil/calificaciones?tipo=emitidas&pagina=1").header("Authorization","Bearer "+token))
            .andExpect(status().isOk()).andReturn();
        List<Number> ids1=JsonPath.read(primera.getResponse().getContentAsString(StandardCharsets.UTF_8),"$.elementos[*].orden");
        List<Number> ids2=JsonPath.read(segunda.getResponse().getContentAsString(StandardCharsets.UTF_8),"$.elementos[*].orden");
        assertThat(ids1).doesNotContainAnyElementsOf(ids2);
        assertThat(ids1.size()+ids2.size()).isGreaterThanOrEqualTo(25);
    }
    @Test void oculta_identidad_eliminada_sin_borrar_su_valoracion() throws Exception {
        long o=orden(id(CLIENTE),id(TECNICO),"finalizado");
        jdbc.update("INSERT INTO reputation.calificaciones(orden_id,calificador_id,calificado_id,puntaje,comentario) VALUES(?,?,?,4,'Comentario conservado')",
            o,id(TECNICO),id(CLIENTE));
        jdbc.update("UPDATE identity.usuarios SET activo=false,eliminado_en=clock_timestamp() WHERE id=?",id(TECNICO));
        mvc.perform(get("/api/perfil/calificaciones?tipo=recibidas").header("Authorization","Bearer "+login(CLIENTE)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.elementos[?(@.orden == "+o+")].contraparte").value(org.hamcrest.Matchers.contains("Cuenta no disponible")))
            .andExpect(jsonPath("$.elementos[?(@.orden == "+o+")].comentario").value(org.hamcrest.Matchers.contains("Comentario conservado")));
    }
}
