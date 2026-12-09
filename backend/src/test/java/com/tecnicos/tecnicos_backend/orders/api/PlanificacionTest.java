package com.tecnicos.tecnicos_backend.orders.api;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.*;
import org.springframework.test.web.servlet.*;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest @AutoConfigureMockMvc @Transactional
class PlanificacionTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired PlatformTransactionManager tm;
    long usuario(String email) { return jdbc.queryForObject("SELECT id FROM identity.usuarios WHERE email=?",Long.class,email); }
    long tecnico() { return usuario("diego.vargas@ejemplo.bo"); }
    long cliente() { return usuario("maria.quispe@ejemplo.bo"); }
    long admin() { return usuario("admin@fixly.bo"); }
    void actor(long id) { jdbc.queryForObject("SELECT set_config('app.usuario_id',?,true)",String.class,""+id); }
    long revision(long o) { return jdbc.queryForObject("SELECT revision FROM orders.atenciones WHERE orden_id=?",Long.class,o); }
    long orden() {
        return jdbc.queryForObject("""
            INSERT INTO orders.ordenes_servicio(cliente_id,categoria_id,descripcion_falla,ubicacion_cliente,direccion_referencia)
            SELECT ?,min(categoria_id),'Falla de prueba logística con detalle',
              (SELECT ST_PointOnSurface(poligono::geometry)::geography FROM geo.zonas_cobertura WHERE tecnico_id=? AND activo LIMIT 1),
              'Dirección privada de prueba logística' FROM identity.tecnico_especialidades WHERE tecnico_id=? RETURNING id
            """,Long.class,cliente(),tecnico(),tecnico());
    }
    long asignar() {
        long o=orden(); actor(tecnico()); jdbc.queryForObject("SELECT orders.cambiar_disponibilidad(true)",String.class);
        assertThat(jdbc.queryForObject("SELECT orders.tomar_servicio(?)",Boolean.class,o)).isTrue(); return o;
    }
    void llegar(long o) {
        actor(cliente()); String codigo=jdbc.queryForObject("SELECT orders.emitir_codigo_llegada(?)",String.class,o);
        actor(tecnico()); assertThat(jdbc.queryForObject("SELECT orders.verificar_llegada(?,?)",Boolean.class,o,codigo)).isTrue();
    }
    void reparar(long o) {
        llegar(o); actor(tecnico());
        long q=jdbc.queryForObject("""
            INSERT INTO billing.cotizaciones(orden_id,creada_por,motivo) VALUES(?,?,'Reparación autorizada de prueba') RETURNING id
            """,Long.class,o,tecnico());
        jdbc.update("INSERT INTO billing.cotizacion_items(cotizacion_id,tipo,descripcion,cantidad,precio_unitario) VALUES(?,'mano_obra','Trabajo autorizado',1,100)",q);
        jdbc.update("UPDATE billing.cotizaciones SET estado='enviada' WHERE id=?",q);
        jdbc.update("UPDATE billing.cotizaciones SET estado='aceptada',respondida_en=clock_timestamp() WHERE id=?",q);
        jdbc.queryForObject("SELECT orders.avanzar_servicio_propio(?,'reparacion')",(r,n)->null,o);
    }
    void entregar(long o) {
        actor(tecnico()); jdbc.queryForObject("SELECT orders.entregar_trabajo(?,?,? ,?,NULL)",(r,n)->null,
            o,revision(o),"Reparación realizada y comprobaciones satisfactorias.","/perfiles/"+UUID.randomUUID()+".pdf");
    }
    void pausar(long o) {
        actor(tecnico()); jdbc.queryForObject("SELECT orders.gestionar_incidencia(?,?,'pausar','Esperando repuesto del fabricante',clock_timestamp()+interval '1 day')",
            (r,n)->null,o,revision(o));
    }
    OffsetDateTime inicio() {
        return LocalDate.now(ZoneId.of("America/La_Paz")).plusDays(2).atTime(10,0).atOffset(ZoneOffset.ofHours(-4));
    }
    long proponer(long o,OffsetDateTime inicio) {
        actor(admin());
        jdbc.queryForObject("SELECT orders.guardar_horario(?,?,?::time,?::time)",(r,n)->null,tecnico(),inicio.getDayOfWeek().getValue(),"08:00","18:00");
        return jdbc.queryForObject("SELECT orders.proponer_visita(?,?,?,?,?,?)",Long.class,o,tecnico(),revision(o),inicio,inicio.plusHours(1),"Visita coordinada con el cliente.");
    }
    void rechaza(Runnable accion) {
        jdbc.execute((ConnectionCallback<Void>) c -> {
            var s=c.setSavepoint();
            try { assertThatThrownBy(accion::run).isInstanceOf(org.springframework.dao.DataAccessException.class); }
            finally { c.rollback(s); c.releaseSavepoint(s); }
            return null;
        });
    }
    String token(String email) throws Exception {
        return JsonPath.read(mvc.perform(post("/api/auth/login").contentType("application/json")
            .content("{\"email\":\""+email+"\",\"password\":\"Fixly2026!\"}")).andExpect(status().isOk()).andReturn()
            .getResponse().getContentAsString(StandardCharsets.UTF_8),"$.token");
    }
    ResultActions getAutenticado(String ruta,String email) throws Exception {
        return mvc.perform(get(ruta).header("Authorization","Bearer "+token(email)));
    }
    @Test void pausa_libera_ocupacion_pero_conserva_responsable() {
        long o=asignar(); llegar(o); pausar(o);
        assertThat(jdbc.queryForObject("SELECT orders.tecnico_sin_ocupacion(?)",Boolean.class,tecnico())).isTrue();
        long otra=orden(); actor(tecnico());
        assertThat(jdbc.queryForObject("SELECT orders.tomar_servicio(?)",Boolean.class,otra)).isTrue();
        assertThat(jdbc.queryForObject("SELECT tecnico_id FROM orders.ordenes_servicio WHERE id=?",Long.class,o)).isEqualTo(tecnico());
        rechaza(()->jdbc.queryForObject("SELECT orders.gestionar_incidencia(?,?,'reanudar','Continuación de la primera atención',NULL)",(r,n)->null,o,revision(o)));
    }
    @Test void despacho_no_notifica_una_categoria_que_dejo_de_estar_activa() {
        long o=orden();
        jdbc.update("UPDATE orders.categorias_servicio SET activa=false WHERE id=(SELECT categoria_id FROM orders.ordenes_servicio WHERE id=?)",o);
        assertThat(jdbc.queryForObject("SELECT orders.generar_ofertas(?,18,15)",Integer.class,o)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.envios_asignacion WHERE orden_id=?",Integer.class,o)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notification.notificaciones WHERE orden_id=? AND tipo='oferta_orden'",Integer.class,o)).isZero();
    }
    @Test void despacho_no_notifica_solicitudes_de_un_cliente_inactivo() {
        long o=orden();
        jdbc.update("UPDATE identity.usuarios SET activo=false WHERE id=?",cliente());
        assertThat(jdbc.queryForObject("SELECT orders.generar_ofertas(?,18,15)",Integer.class,o)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.envios_asignacion WHERE orden_id=?",Integer.class,o)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notification.notificaciones WHERE orden_id=? AND tipo='oferta_orden'",Integer.class,o)).isZero();
    }
    @Test void entrega_libera_y_cerrar_otra_orden_no_libera_visita_activa() {
        long o=asignar(); reparar(o); entregar(o);
        assertThat(jdbc.queryForObject("SELECT orders.tecnico_sin_ocupacion(?)",Boolean.class,tecnico())).isTrue();
        long otra=orden(); actor(tecnico()); assertThat(jdbc.queryForObject("SELECT orders.tomar_servicio(?)",Boolean.class,otra)).isTrue();
        actor(cliente()); jdbc.queryForObject("SELECT orders.responder_entrega(?,?,true,'Recibí el trabajo conforme')",(r,n)->null,o,revision(o));
        assertThat(jdbc.queryForObject("SELECT disponibilidad::text FROM identity.perfiles_tecnico WHERE usuario_id=?",String.class,tecnico())).isEqualTo("ocupado");
    }
    @Test void dos_reservas_superpuestas_se_rechazan_incluyendo_margen() {
        long o=orden(); long otra=orden(); proponer(o,inicio());
        actor(admin());
        rechaza(()->jdbc.queryForObject("SELECT orders.proponer_visita(?,?,?,?,?,?)",Long.class,
            otra,tecnico(),revision(otra),inicio().plusHours(1).plusMinutes(10),inicio().plusHours(2),"Segunda visita con horario incompatible."));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.visitas WHERE orden_id=?",Integer.class,otra)).isZero();
    }
    @Test void visitas_consecutivas_respetan_margen_y_no_ocupan_hoy() {
        long o=orden(); long otra=orden(); proponer(o,inicio()); proponer(otra,inicio().plusMinutes(75));
        assertThat(jdbc.queryForObject("SELECT orders.tecnico_sin_ocupacion(?)",Boolean.class,tecnico())).isTrue();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.auditoria_agenda WHERE origen='visitas'",Integer.class)).isGreaterThanOrEqualTo(2);
    }
    @Test void confirmar_reserva_asigna_sin_marcar_en_camino() {
        long o=orden(),v=proponer(o,inicio()); actor(tecnico());
        jdbc.queryForObject("SELECT orders.gestionar_visita(?,0,'aceptar','Confirmo mi visita programada')",(r,n)->null,v);
        assertThat(jdbc.queryForObject("SELECT tecnico_id FROM orders.ordenes_servicio WHERE id=?",Long.class,o)).isEqualTo(tecnico());
        assertThat(jdbc.queryForObject("SELECT estado::text FROM orders.ordenes_servicio WHERE id=?",String.class,o)).isEqualTo("solicitado");
        assertThat(jdbc.queryForObject("SELECT geo.orden_en_trayecto(?)",Boolean.class,o)).isFalse();
        rechaza(()->jdbc.queryForObject("SELECT orders.gestionar_visita(?,1,'iniciar','Inicio anticipado no permitido')",(r,n)->null,v));
    }
    @Test void horario_laboral_no_puede_dejar_reservas_fuera_de_jornada() {
        long o=orden(); proponer(o,inicio()); actor(admin());
        rechaza(()->jdbc.queryForObject("SELECT orders.guardar_horario(?,?,?::time,?::time)",(r,n)->null,
            tecnico(),inicio().getDayOfWeek().getValue(),"12:00","18:00"));
    }
    @Test void propuesta_vencida_no_se_confirma_y_limpieza_es_idempotente() {
        long o=orden(),v=proponer(o,inicio()); jdbc.update("UPDATE orders.visitas SET vence_en=clock_timestamp()-interval '1 minute' WHERE id=?",v);
        actor(tecnico()); rechaza(()->jdbc.queryForObject("SELECT orders.gestionar_visita(?,0,'aceptar','Confirmo fuera del plazo permitido')",(r,n)->null,v));
        jdbc.queryForObject("SELECT orders.mantener_agenda()",(r,n)->null);
        jdbc.queryForObject("SELECT orders.mantener_agenda()",(r,n)->null);
        assertThat(jdbc.queryForObject("SELECT estado FROM orders.visitas WHERE id=?",String.class,v)).isEqualTo("vencida");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.eventos_atencion WHERE orden_id=? AND accion='visita_vencida'",Integer.class,o)).isEqualTo(1);
    }
    @Test void oferta_vencida_se_reconsidera_en_otro_intento_y_conserva_historia() {
        long o=orden(); actor(tecnico()); jdbc.queryForObject("SELECT orders.cambiar_disponibilidad(true)",String.class);
        jdbc.queryForObject("SELECT orders.generar_ofertas(?)",Integer.class,o);
        jdbc.update("UPDATE orders.ofertas_orden SET enviada_en=clock_timestamp()-interval '20 minutes',expira_en=clock_timestamp()-interval '18 minutes' WHERE orden_id=?",o);
        jdbc.update("UPDATE orders.envios_asignacion SET enviada_en=clock_timestamp()-interval '20 minutes' WHERE orden_id=?",o);
        jdbc.update("UPDATE orders.busquedas_servicio SET hasta=clock_timestamp()-interval '1 minute' WHERE orden_id=?",o);
        jdbc.queryForObject("SELECT orders.mantener_ofertas()",Integer.class); actor(cliente());
        jdbc.queryForObject("SELECT orders.reintentar_busqueda(?,?)",(r,n)->null,o,revision(o));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.envios_asignacion WHERE orden_id=? AND tecnico_id=?",Integer.class,o,tecnico())).isEqualTo(2);
    }
    @Test void panel_no_revive_una_oferta_rechazada() {
        long o=orden(); actor(tecnico()); jdbc.queryForObject("SELECT orders.cambiar_disponibilidad(true)",String.class);
        jdbc.queryForObject("SELECT orders.generar_ofertas(?)",Integer.class,o);
        jdbc.update("UPDATE orders.ofertas_orden SET estado='rechazada',respondida_en=clock_timestamp() WHERE orden_id=? AND tecnico_id=?",o,tecnico());
        assertThat(jdbc.queryForObject("SELECT orders.tomar_servicio(?)",Boolean.class,o)).isFalse();
    }
    @Test void correccion_conserva_entrega_observada_y_permite_segunda_conformidad() {
        long o=asignar(); reparar(o); entregar(o); actor(cliente());
        jdbc.queryForObject("SELECT orders.responder_entrega(?,?,false,'Persiste una vibración del equipo')",(r,n)->null,o,revision(o));
        actor(admin()); jdbc.queryForObject("SELECT orders.autorizar_correccion(?,?,'Corregir la fijación sin costo adicional')",(r,n)->null,o,revision(o));
        actor(tecnico()); jdbc.queryForObject("SELECT orders.gestionar_incidencia(?,?,'reanudar','Corrección de fijación autorizada',NULL)",(r,n)->null,o,revision(o));
        entregar(o); actor(cliente()); jdbc.queryForObject("SELECT orders.responder_entrega(?,?,true,'Ahora el equipo funciona correctamente')",(r,n)->null,o,revision(o));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.entregas WHERE orden_id=?",Integer.class,o)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT conformidad FROM orders.entregas WHERE orden_id=? AND version=1",String.class,o)).isEqualTo("observado");
        assertThat(jdbc.queryForObject("SELECT estado::text FROM orders.ordenes_servicio WHERE id=?",String.class,o)).isEqualTo("finalizado");
    }
    @Test void no_se_cancela_un_trabajo_ya_entregado() {
        long o=asignar(); reparar(o); entregar(o); actor(admin());
        rechaza(()->jdbc.queryForObject("SELECT admin_svc.resolver_atencion(?,?,'cancelar','Intento de cancelar trabajo entregado',NULL)",(r,n)->null,o,revision(o)));
    }
    @Test void diagnostico_sin_reparacion_tiene_resultado_y_no_crea_cargos() {
        long o=asignar(); llegar(o); actor(tecnico());
        jdbc.queryForObject("SELECT orders.registrar_diagnostico(?,?,?,'no_reparable',?,NULL,NULL,NULL)",Long.class,
            o,revision(o),"Se comprobó daño irreversible en el componente principal.","Se recomienda reemplazar el equipo.");
        actor(admin()); jdbc.queryForObject("SELECT orders.cerrar_sin_reparacion(?,?,'no_reparable','Se informó al cliente y se cierra sin reparación')",(r,n)->null,o,revision(o));
        assertThat(jdbc.queryForObject("SELECT resultado_cierre FROM orders.atenciones WHERE orden_id=?",String.class,o)).isEqualTo("no_reparable");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM billing.pagos WHERE orden_id=?",Integer.class,o)).isZero();
    }
    @Test void informe_es_privado_escapa_html_y_reemitir_es_idempotente() throws Exception {
        long o=asignar(); jdbc.update("UPDATE orders.ordenes_servicio SET descripcion_falla='<script>alert(1)</script> Falla declarada' WHERE id=?",o);
        String t=token("maria.quispe@ejemplo.bo");
        String ruta="/api/servicios/"+o+"/informes";
        var a=mvc.perform(post(ruta).header("Authorization","Bearer "+t)).andExpect(status().isOk()).andReturn();
        long informe=((Number)JsonPath.read(a.getResponse().getContentAsString(),"$.id")).longValue();
        mvc.perform(post(ruta).header("Authorization","Bearer "+t)).andExpect(jsonPath("$.id").value(informe));
        getAutenticado(ruta+"/"+informe,"maria.quispe@ejemplo.bo").andExpect(status().isOk())
            .andExpect(header().string("Cache-Control","no-store")).andExpect(header().exists("Content-Security-Policy"))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("&lt;script&gt;")))
            .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("<script>"))));
        getAutenticado(ruta+"/"+informe,"jorge.mamani@ejemplo.bo").andExpect(status().isNotFound());
    }
    @Test void agenda_y_gestion_no_exponen_contactos_ni_ubicaciones_y_se_acotan() throws Exception {
        long o=orden(); proponer(o,inicio());
        var r=getAutenticado("/api/agenda?desde="+inicio().toLocalDate()+"&hasta="+inicio().toLocalDate(),"maria.quispe@ejemplo.bo")
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(r).doesNotContain("latitud","longitud","telefono","email","codigo_hash");
        getAutenticado("/api/servicios/"+o+"/gestion","jorge.mamani@ejemplo.bo").andExpect(status().isNotFound());
        getAutenticado("/api/agenda?desde=2026-01-01&hasta=2026-12-31","admin@fixly.bo").andExpect(status().isBadRequest());
    }
    @Test void visita_de_continuacion_confirma_llegada_sin_retroceder_etapa() {
        long o=asignar(); reparar(o); pausar(o);
        // Franja en curso; el inicio futuro se valida al proponer, no se inventan llegadas.
        var ahora=OffsetDateTime.now(ZoneOffset.ofHours(-4));
        var inicio=ahora.getHour()==23 && ahora.getMinute()>=44
            ? ahora.plusDays(1).toLocalDate().atStartOfDay().atOffset(ZoneOffset.ofHours(-4))
            : ahora.plusMinutes(1).withSecond(0).withNano(0);
        actor(admin()); jdbc.queryForObject("SELECT orders.guardar_horario(?,?,?::time,?::time)",(r,n)->null,
            tecnico(),inicio.getDayOfWeek().getValue(),"00:00","23:59");
        long v=jdbc.queryForObject("SELECT orders.proponer_visita(?,?,?,?,?,?)",Long.class,o,tecnico(),revision(o),
            inicio,inicio.plusMinutes(15),"Visita para continuar la reparación.");
        actor(tecnico()); jdbc.queryForObject("SELECT orders.gestionar_visita(?,0,'aceptar','Confirmo la visita de continuación')",(r,n)->null,v);
        jdbc.queryForObject("SELECT orders.gestionar_visita(?,1,'iniciar','Inicio el trayecto de continuación')",(r,n)->null,v);
        long version=jdbc.queryForObject("SELECT version_sesion FROM identity.usuarios WHERE id=?",Long.class,tecnico());
        var sesion=jdbc.queryForObject("SELECT geo.iniciar_sesion_gps(?,'web',false,?,clock_timestamp()+interval '30 minutes')",UUID.class,o,version);
        assertThat(jdbc.queryForObject("SELECT visita_id FROM geo.sesiones_seguimiento WHERE id=?",Long.class,sesion)).isEqualTo(v);
        jdbc.update("UPDATE orders.atenciones SET codigo_emitido=clock_timestamp()-interval '2 minutes' WHERE orden_id=?",o);
        llegar(o);
        assertThat(jdbc.queryForObject("SELECT estado::text FROM orders.ordenes_servicio WHERE id=?",String.class,o)).isEqualTo("en_reparacion");
        assertThat(jdbc.queryForObject("SELECT estado FROM orders.visitas WHERE id=?",String.class,v)).isEqualTo("en_atencion");
        assertThat(jdbc.queryForObject("SELECT cerrada_en IS NOT NULL FROM geo.sesiones_seguimiento WHERE id=?",Boolean.class,sesion)).isTrue();
        rechaza(()->jdbc.queryForObject("SELECT geo.reportar_posicion_sesion(?, -16.5,-68.135,10::real,clock_timestamp())",Boolean.class,sesion));
    }
    @Test void metricas_exponen_muestras_y_paginacion_real() throws Exception {
        getAutenticado("/api/admin/operacion?pagina=0","admin@fixly.bo").andExpect(status().isOk())
            .andExpect(jsonPath("$.totalPendientes").isNumber()).andExpect(jsonPath("$.operativos.visitasConDuracion").isNumber())
            .andExpect(jsonPath("$.esperas").isArray()).andExpect(jsonPath("$.cierres").isArray());
    }
    long finalizarConMantenimiento() {
        actor(cliente()); long equipo=jdbc.queryForObject("SELECT orders.guardar_equipo(NULL,NULL,NULL,'Equipo de mantenimiento',NULL,NULL,NULL,true)",Long.class);
        long o=orden(); jdbc.queryForObject("SELECT orders.vincular_equipo(?,?)",(r,n)->null,o,equipo);
        actor(tecnico()); jdbc.queryForObject("SELECT orders.cambiar_disponibilidad(true)",String.class);
        assertThat(jdbc.queryForObject("SELECT orders.tomar_servicio(?)",Boolean.class,o)).isTrue(); reparar(o);
        jdbc.queryForObject("SELECT orders.entregar_trabajo(?,?,?,?,CURRENT_DATE+3)",(r,n)->null,o,revision(o),
            "Reparación completada con mantenimiento recomendado.","/perfiles/"+UUID.randomUUID()+".pdf");
        actor(cliente()); jdbc.queryForObject("SELECT orders.responder_entrega(?,?,true,'Conforme con el trabajo y sus comprobaciones')",(r,n)->null,o,revision(o));
        return jdbc.queryForObject("SELECT id FROM orders.recomendaciones_mantenimiento WHERE orden_id=?",Long.class,o);
    }
    @Test void mantenimiento_nace_al_finalizar_y_recordatorio_no_se_duplica() {
        long m=finalizarConMantenimiento();
        jdbc.queryForObject("SELECT orders.mantener_agenda()",(r,n)->null);
        jdbc.queryForObject("SELECT orders.mantener_agenda()",(r,n)->null);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notification.notificaciones WHERE orden_id=(SELECT orden_id FROM orders.recomendaciones_mantenimiento WHERE id=?) AND mensaje LIKE 'Tienes una recomendación%'",Integer.class,m)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT orden_siguiente FROM orders.recomendaciones_mantenimiento WHERE id=?",Long.class,m)).isNull();
    }
    @Test void recomendacion_se_pospone_con_revision_y_otro_cliente_no_la_modifica() {
        long m=finalizarConMantenimiento(); actor(cliente());
        jdbc.queryForObject("SELECT orders.gestionar_mantenimiento(?,0,'posponer',CURRENT_DATE+15,'El equipo no estará disponible esta semana')",(r,n)->null,m);
        assertThat(jdbc.queryForObject("SELECT revision FROM orders.recomendaciones_mantenimiento WHERE id=?",Long.class,m)).isEqualTo(1);
        actor(usuario("jorge.mamani@ejemplo.bo"));
        rechaza(()->jdbc.queryForObject("SELECT orders.gestionar_mantenimiento(?,1,'descartar',NULL,'No corresponde a mi equipo de trabajo')",(r,n)->null,m));
    }
    @Test void solicitud_de_mantenimiento_se_vincula_una_sola_vez() {
        long m=finalizarConMantenimiento(); actor(cliente());
        long equipo=jdbc.queryForObject("SELECT equipo_id FROM orders.recomendaciones_mantenimiento WHERE id=?",Long.class,m);
        long nueva=orden(); jdbc.queryForObject("SELECT orders.vincular_equipo(?,?)",(r,n)->null,nueva,equipo);
        jdbc.queryForObject("SELECT orders.vincular_mantenimiento(?,?)",(r,n)->null,nueva,m);
        jdbc.queryForObject("SELECT orders.vincular_mantenimiento(?,?)",(r,n)->null,nueva,m);
        assertThat(jdbc.queryForObject("SELECT orden_siguiente FROM orders.recomendaciones_mantenimiento WHERE id=?",Long.class,m)).isEqualTo(nueva);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders.eventos_atencion WHERE orden_id=? AND accion='origen_mantenimiento'",Integer.class,nueva)).isEqualTo(1);
    }
    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void reservas_concurrentes_no_duplican_el_horario() throws Exception {
        long a=orden(),b=orden(); var tx=new TransactionTemplate(tm);
        var fecha=inicio();
        var anterior=jdbc.queryForList("SELECT desde,hasta FROM orders.horarios_tecnico WHERE tecnico_id=? AND dia=?",tecnico(),fecha.getDayOfWeek().getValue());
        tx.execute(s->{actor(admin());jdbc.queryForObject("SELECT orders.guardar_horario(?,?,?::time,?::time)",(r,n)->null,
            tecnico(),fecha.getDayOfWeek().getValue(),"08:00","18:00");return null;});
        try(var pool=Executors.newFixedThreadPool(2)) {
            var barrera=new CountDownLatch(1);
            java.util.function.LongFunction<Callable<Boolean>> reservar=o->()->{
                barrera.await();
                try { return tx.execute(s->{actor(admin());jdbc.queryForObject("SELECT orders.proponer_visita(?,?,?,?,?,?)",Long.class,
                    o,tecnico(),revision(o),fecha,fecha.plusHours(1),"Reserva concurrente de prueba aislada.");return true;}); }
                catch(org.springframework.dao.DataAccessException e) { return false; }
            };
            var x=pool.submit(reservar.apply(a));var y=pool.submit(reservar.apply(b));barrera.countDown();
            assertThat(List.of(x.get(15,TimeUnit.SECONDS),y.get(15,TimeUnit.SECONDS))).containsExactlyInAnyOrder(true,false);
        } finally {
            for(long o:List.of(a,b)) {
                jdbc.update("DELETE FROM notification.notificaciones WHERE orden_id=?",o);
                jdbc.update("DELETE FROM orders.eventos_atencion WHERE orden_id=?",o);
                jdbc.update("DELETE FROM orders.atenciones WHERE orden_id=?",o);
                jdbc.update("DELETE FROM orders.busquedas_servicio WHERE orden_id=?",o);
                jdbc.update("DELETE FROM orders.ordenes_servicio WHERE id=?",o);
            }
            if(anterior.isEmpty()) jdbc.update("DELETE FROM orders.horarios_tecnico WHERE tecnico_id=? AND dia=?",tecnico(),fecha.getDayOfWeek().getValue());
            else jdbc.update("UPDATE orders.horarios_tecnico SET desde=?,hasta=? WHERE tecnico_id=? AND dia=?",
                anterior.getFirst().get("desde"),anterior.getFirst().get("hasta"),tecnico(),fecha.getDayOfWeek().getValue());
        }
    }
    @Test void ausencias_sin_registro_y_diagnostico_antiguo_no_justifican_cierre() {
        long o=asignar(); actor(admin());
        rechaza(()->jdbc.queryForObject("SELECT orders.cerrar_sin_reparacion(?,?,'cliente_ausente','No hay un evento que respalde la ausencia')",(r,n)->null,o,revision(o)));
        llegar(o); actor(tecnico());
        for(String resultado:List.of("no_reparable","reparacion_propuesta")) jdbc.queryForObject(
            "SELECT orders.registrar_diagnostico(?,?,?,?,?,NULL,NULL,NULL)",Long.class,
            o,revision(o),"Hallazgo técnico documentado para comprobar el cierre.",resultado,"Evaluación y recomendación técnica de prueba.");
        actor(admin());
        rechaza(()->jdbc.queryForObject("SELECT orders.cerrar_sin_reparacion(?,?,'no_reparable','El diagnóstico vigente ya tiene otra conclusión')",(r,n)->null,o,revision(o)));
    }
    @Test void evidencias_versionadas_reales_se_descargan_solo_por_participantes() throws Exception {
        long o=asignar(); reparar(o);
        String t=token("diego.vargas@ejemplo.bo");
        var archivo=new org.springframework.mock.web.MockMultipartFile("evidencia","trabajo.pdf","application/pdf","%PDF-1.4\nPrueba privada".getBytes(StandardCharsets.US_ASCII));
        mvc.perform(multipart("/api/servicios/"+o+"/atencion/entrega").file(archivo)
            .param("revision",""+revision(o)).param("trabajo","Trabajo completo con comprobación y archivo privado.")
            .header("Authorization","Bearer "+t)).andExpect(status().isNoContent());
        long entrega=jdbc.queryForObject("SELECT id FROM orders.entregas WHERE orden_id=?",Long.class,o);
        String ruta="/api/servicios/"+o+"/entregas/"+entrega+"/evidencia";
        getAutenticado(ruta,"maria.quispe@ejemplo.bo").andExpect(status().isOk())
            .andExpect(header().string("X-Content-Type-Options","nosniff"))
            .andExpect(header().string("Cache-Control","no-store"));
        getAutenticado(ruta,"admin@fixly.bo").andExpect(status().isOk());
        getAutenticado(ruta,"jorge.mamani@ejemplo.bo").andExpect(status().isNotFound());
    }
}
