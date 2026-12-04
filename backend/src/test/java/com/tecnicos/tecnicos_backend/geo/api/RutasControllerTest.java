package com.tecnicos.tecnicos_backend.geo.api;

import com.jayway.jsonpath.JsonPath;
import com.tecnicos.tecnicos_backend.geo.application.*;
import com.tecnicos.tecnicos_backend.geo.infrastructure.ProveedorRutas;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest @AutoConfigureMockMvc @Transactional
class RutasControllerTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired SeguimientoService seguimiento;
    @MockitoBean ProveedorRutas proveedor;
    RutasService rutas;
    long id(String email) { return jdbc.queryForObject("SELECT id FROM identity.usuarios WHERE email=?",Long.class,email); }
    long cliente() { return id("maria.quispe@ejemplo.bo"); }
    long tecnico() { return id("diego.vargas@ejemplo.bo"); }
    void actor(long id) { jdbc.queryForObject("SELECT set_config('app.usuario_id',?,true)",String.class,""+id); }
    long orden(boolean gps) {
        long o=jdbc.queryForObject("""
            INSERT INTO orders.ordenes_servicio(cliente_id,categoria_id,descripcion_falla,
              ubicacion_cliente,direccion_referencia)
            VALUES(?,(SELECT min(categoria_id) FROM identity.tecnico_especialidades WHERE tecnico_id=?),
              'Fixture de ruta autorizada',ST_SetSRID(ST_MakePoint(-68.135,-16.5),4326)::geography,
              'Entrada registrada de prueba') RETURNING id
            """,Long.class,cliente(),tecnico());
        actor(tecnico());
        jdbc.queryForObject("SELECT orders.cambiar_disponibilidad(true)",String.class);
        jdbc.queryForObject("SELECT orders.tomar_servicio(?)",Boolean.class,o);
        if(gps) {
            actor(tecnico());
            long version=jdbc.queryForObject("SELECT version_sesion FROM identity.usuarios WHERE id=?",Long.class,tecnico());
            var s=jdbc.queryForObject("SELECT geo.iniciar_sesion_gps(?,'web',false,?,clock_timestamp()+interval '20 minutes')",UUID.class,o,version);
            jdbc.queryForObject("SELECT geo.reportar_posicion_sesion(?,-16.496,-68.139,10::real,clock_timestamp())",Boolean.class,s);
        }
        return o;
    }
    String token(String email) throws Exception {
        return JsonPath.read(mvc.perform(post("/api/auth/login").contentType("application/json")
            .content("{\"email\":\""+email+"\",\"password\":\"Fixly2026!\"}")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8),"$.token");
    }
    SeguimientoService.Acceso acceso(long usuario,long orden) {
        long version=jdbc.queryForObject("SELECT version_sesion FROM identity.usuarios WHERE id=?",Long.class,usuario);
        return new SeguimientoService.Acceso(usuario,orden,version,Instant.now().plusSeconds(600));
    }
    ProveedorRutas.Ruta calcular(long usuario,long orden,boolean consentimiento) {
        return rutas.calcular(acceso(usuario,orden),consentimiento);
    }
    @BeforeEach void preparar() {
        rutas=new RutasService(seguimiento,jdbc,proveedor);
        when(proveedor.calcular(any(),any())).thenReturn(new ProveedorRutas.Ruta(
            List.of(new ProveedorRutas.Punto(-16.496,-68.139),new ProveedorRutas.Punto(-16.5,-68.135)),900,150));
    }
    @Test void solo_participantes_con_consentimiento_y_gps_reciente_consultan() throws Exception {
        long o=orden(true);
        mvc.perform(post("/api/ordenes/"+o+"/seguimiento/ruta")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/ordenes/"+o+"/seguimiento/ruta").header("Authorization","Bearer "+token("jorge.mamani@ejemplo.bo"))
            .contentType("application/json").content("{\"consentimiento\":true}")).andExpect(status().isNotFound());
        mvc.perform(post("/api/ordenes/"+o+"/seguimiento/ruta").header("Authorization","Bearer "+token("admin@fixly.bo"))
            .contentType("application/json").content("{\"consentimiento\":true}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/ordenes/"+o+"/seguimiento/ruta").header("Authorization","Bearer "+token("maria.quispe@ejemplo.bo"))
            .contentType("application/json").content("{\"consentimiento\":false}")).andExpect(status().isBadRequest());
        verifyNoInteractions(proveedor);
        for(String email:List.of("maria.quispe@ejemplo.bo","diego.vargas@ejemplo.bo")) {
            mvc.perform(post("/api/ordenes/"+o+"/seguimiento/ruta").header("Authorization","Bearer "+token(email))
                .contentType("application/json").content("{\"consentimiento\":true}"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.puntos.length()").value(2)).andExpect(jsonPath("$.duracionSegundos").value(150));
        }
        verify(proveedor,times(2)).calcular(new ProveedorRutas.Punto(-16.496,-68.139),new ProveedorRutas.Punto(-16.5,-68.135));
    }
    @Test void sin_gps_no_consulta_ni_fabrica_ruta() {
        long o=orden(false);
        assertThatThrownBy(()->calcular(cliente(),o,true)).hasMessageContaining("ubicación reciente");
        verifyNoInteractions(proveedor);
    }
    @Test void sin_consentimiento_no_sale_ninguna_coordenada() {
        long o=orden(true);
        assertThatThrownBy(()->calcular(cliente(),o,false)).hasMessageContaining("Autoriza");
        verifyNoInteractions(proveedor);
    }
    @Test void cerrar_trayecto_durante_calculo_descarta_la_ruta() {
        long o=orden(true);
        when(proveedor.calcular(any(),any())).thenAnswer(i-> {
            actor(cliente());
            String codigo=jdbc.queryForObject("SELECT orders.emitir_codigo_llegada(?)",String.class,o);
            actor(tecnico());
            jdbc.queryForObject("SELECT orders.verificar_llegada(?,?)",Boolean.class,o,codigo);
            return new ProveedorRutas.Ruta(List.of(),0,0);
        });
        assertThatThrownBy(()->calcular(cliente(),o,true)).hasMessage("El seguimiento no está disponible.");
    }
    @Test void limita_consultas_repetidas_por_cuenta() {
        long o=orden(true);
        assertThat(calcular(cliente(),o,true).distanciaMetros()).isEqualTo(900);
        assertThatThrownBy(()->calcular(cliente(),o,true)).hasMessageContaining("30 segundos");
        verify(proveedor).calcular(any(),any());
    }
    @Test void posicion_antigua_no_se_envia_al_proveedor() {
        long o=orden(true);
        jdbc.update("UPDATE geo.ubicacion_actual SET capturado_en=clock_timestamp()-interval '31 seconds' WHERE orden_id=?",o);
        assertThatThrownBy(()->calcular(cliente(),o,true)).hasMessageContaining("ubicación reciente");
        verifyNoInteractions(proveedor);
    }
    @Test void revocar_sesion_durante_calculo_impide_devolver_ruta() {
        long o=orden(true);
        when(proveedor.calcular(any(),any())).thenAnswer(i-> {
            jdbc.update("UPDATE identity.usuarios SET version_sesion=version_sesion+1 WHERE id=?",cliente());
            return new ProveedorRutas.Ruta(List.of(),0,0);
        });
        assertThatThrownBy(()->calcular(cliente(),o,true)).hasMessage("El seguimiento no está disponible.");
    }
    @Test void jwt_expirado_no_consulta_proveedor() {
        long o=orden(true); var a=acceso(cliente(),o);
        assertThatThrownBy(()->rutas.calcular(new SeguimientoService.Acceso(a.usuario(),o,a.version(),Instant.now().minusSeconds(1)),true))
            .hasMessage("El seguimiento no está disponible.");
        verifyNoInteractions(proveedor);
    }
}
