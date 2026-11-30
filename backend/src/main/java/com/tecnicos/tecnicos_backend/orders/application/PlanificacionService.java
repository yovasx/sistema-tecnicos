package com.tecnicos.tecnicos_backend.orders.application;

import com.tecnicos.tecnicos_backend.orders.api.PlanificacionController.*;
import com.tecnicos.tecnicos_backend.identity.domain.RolUsuario;
import com.tecnicos.tecnicos_backend.shared.persistence.AuditoriaContexto;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import com.tecnicos.tecnicos_backend.shared.storage.AlmacenArchivos;
import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import tools.jackson.databind.*;
import java.io.*;
import java.time.*;
import java.util.*;

@Service
public class PlanificacionService {
    private final JdbcTemplate jdbc;
    private final AuditoriaContexto auditoria;
    private final ObjectMapper json;
    private final AlmacenArchivos archivos;
    public PlanificacionService(JdbcTemplate jdbc,AuditoriaContexto auditoria,ObjectMapper json,AlmacenArchivos archivos) {
        this.jdbc=jdbc;this.auditoria=auditoria;this.json=json;this.archivos=archivos;
    }
    private JsonNode datos(String sql,Object... args) { return json.readTree(jdbc.queryForObject(sql,String.class,args)); }
    private boolean admin(UsuarioAutenticado u) { return u.rol()==RolUsuario.administrador; }
    private void participante(UsuarioAutenticado u,long orden) {
        if(!Boolean.TRUE.equals(jdbc.queryForObject("""
            SELECT EXISTS(SELECT 1 FROM orders.ordenes_servicio WHERE id=? AND (cliente_id=? OR tecnico_id=? OR ?))
            """,Boolean.class,orden,u.id(),u.id(),admin(u)))) throw new ApiException(HttpStatus.NOT_FOUND,"ORDEN_NO_DISPONIBLE","La orden no está disponible.");
    }
    private static final String VISITAS = """
        SELECT v.id,v.orden_id orden,v.tecnico_id tecnico,
            CASE WHEN u.eliminado_en IS NULL THEN concat_ws(' ',u.nombre,u.apellido) ELSE 'Identidad no disponible' END nombre,
            c.nombre categoria,v.revision,v.tipo,v.estado,v.inicio_previsto inicio,v.fin_previsto fin,
            v.vence_en "venceEn",v.trayecto_en "trayectoEn",v.llegada_en "llegadaEn",v.terminada_en "terminadaEn",
            v.motivo,v.resultado,v.origen,
            (v.estado='programada' AND v.fin_previsto<clock_timestamp()) atrasada
        FROM orders.visitas v JOIN orders.ordenes_servicio o ON o.id=v.orden_id
        JOIN orders.categorias_servicio c ON c.id=o.categoria_id JOIN identity.usuarios u ON u.id=v.tecnico_id
        """;
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public JsonNode agenda(UsuarioAutenticado u,LocalDate desde,LocalDate hasta,Long tecnico) {
        var hoy=LocalDate.now(ZoneId.of("America/La_Paz"));
        if(desde==null) desde=hoy;
        if(hasta==null) hasta=desde.plusDays(6);
        if(hasta.isBefore(desde) || hasta.isAfter(desde.plusDays(30)))
            throw new ApiException(HttpStatus.BAD_REQUEST,"FECHAS_INVALIDAS","Selecciona hasta 31 días de agenda.");
        var zona=ZoneId.of("America/La_Paz");
        var visitas=datos("SELECT coalesce(jsonb_agg(x ORDER BY x.inicio NULLS FIRST,x.id),'[]'::jsonb)::text FROM ("+VISITAS+"""
             WHERE (o.cliente_id=? OR v.tecnico_id=? OR ?) AND (?::bigint IS NULL OR v.tecnico_id=?)
               AND ((v.inicio_previsto>=? AND v.inicio_previsto<?) OR v.estado IN ('en_camino','en_atencion'))
             ORDER BY v.inicio_previsto NULLS FIRST,v.id LIMIT 500) x
            """,u.id(),u.id(),admin(u),tecnico,tecnico,desde.atStartOfDay(zona).toOffsetDateTime(),hasta.plusDays(1).atStartOfDay(zona).toOffsetDateTime());
        var resultado=json.createObjectNode();
        resultado.set("visitas",visitas);resultado.put("limite",500);
        resultado.set("configuracion",datos("""
            SELECT jsonb_build_object('margenMinutos',margen_minutos,'duracionInmediataMinutos',duracion_inmediata_minutos)::text
            FROM orders.configuracion_operativa WHERE id=1
            """));
        resultado.set("horarios",datos("""
            SELECT coalesce(jsonb_agg(x),'[]'::jsonb)::text FROM
              (SELECT h.tecnico_id tecnico,h.dia,h.desde,h.hasta FROM orders.horarios_tecnico h WHERE ? OR h.tecnico_id=? ORDER BY tecnico,dia) x
            """,admin(u),u.id()));
        resultado.set("tecnicos",datos("""
            SELECT coalesce(jsonb_agg(x),'[]'::jsonb)::text FROM
              (SELECT u.id,concat_ws(' ',u.nombre,u.apellido) nombre FROM identity.usuarios u
                JOIN identity.perfiles_tecnico p ON p.usuario_id=u.id
                WHERE u.activo AND u.eliminado_en IS NULL AND p.estado_validacion='aprobado' AND (? OR u.id=?)
                ORDER BY u.id LIMIT 100) x
            """,admin(u),u.rol()==RolUsuario.tecnico?u.id():-1));
        return resultado;
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public JsonNode gestion(UsuarioAutenticado u,long orden) {
        participante(u,orden);
        var r=json.createObjectNode();
        r.set("visitas",datos("SELECT coalesce(jsonb_agg(x ORDER BY x.id),'[]'::jsonb)::text FROM ("+VISITAS+" WHERE v.orden_id=?) x",orden));
        r.set("diagnosticos",datos("""
            SELECT coalesce(jsonb_agg(x ORDER BY x.id DESC),'[]'::jsonb)::text FROM
              (SELECT id,hallazgo,resultado,recomendacion,repuesto,responsable_repuesto responsable,
                fecha_repuesto "fechaRepuesto",creado_en "creadoEn" FROM orders.diagnosticos WHERE orden_id=?) x
            """,orden));
        r.set("entregas",datos("""
            SELECT coalesce(jsonb_agg(x ORDER BY x.version DESC),'[]'::jsonb)::text FROM
              (SELECT id,version,trabajo,entregado_en "entregadoEn",conformidad,respuesta,respondida_en "respondidaEn",
                mantenimiento,evidencia_url IS NOT NULL "evidenciaDisponible" FROM orders.entregas WHERE orden_id=?) x
            """,orden));
        r.set("informes",datos("""
            SELECT coalesce(jsonb_agg(x ORDER BY x.version DESC),'[]'::jsonb)::text FROM
              (SELECT id,version,definitivo,emitido_en "emitidoEn" FROM orders.informes_servicio WHERE orden_id=?) x
            """,orden));
        r.set("resultado",datos("""
            SELECT jsonb_build_object('cierre',resultado_cierre,'correccionPendiente',correccion_pendiente)::text
            FROM orders.atenciones WHERE orden_id=?
            """,orden));
        if(admin(u)) r.set("asignaciones",datos("""
            SELECT coalesce(jsonb_agg(x ORDER BY x.enviada DESC),'[]'::jsonb)::text FROM
              (SELECT intento,tecnico_id tecnico,enviada_en enviada,estado,criterios FROM orders.envios_asignacion WHERE orden_id=?) x
            """,orden));
        return r;
    }
    @Transactional public long proponer(long orden,Propuesta r) {
        auditoria.aplicarEnTransaccion();
        return jdbc.queryForObject("SELECT orders.proponer_visita(?,?,?,?,?,?)",Long.class,orden,r.tecnico(),r.revision(),r.inicio(),r.fin(),r.motivo());
    }
    @Transactional public void horario(Horario r) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.guardar_horario(?,?,?::time,?::time)",(rs,n)->null,r.tecnico(),r.dia(),r.desde().toString(),r.hasta().toString());
    }
    @Transactional public void configuracion(Configuracion r) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.guardar_configuracion(?,?,?)",(rs,n)->null,r.margenMinutos(),r.duracionInmediataMinutos(),r.motivo());
    }
    @Transactional public void visita(long visita,Accion r) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.gestionar_visita(?,?,?,?)",(rs,n)->null,visita,r.revision(),r.accion(),r.motivo());
    }
    @Transactional public long diagnostico(long orden,Diagnostico r) {
        auditoria.aplicarEnTransaccion();
        return jdbc.queryForObject("SELECT orders.registrar_diagnostico(?,?,?,?,?,?,?,?)",Long.class,
            orden,r.revision(),r.hallazgo(),r.resultado(),r.recomendacion(),r.repuesto(),r.responsable(),r.fechaRepuesto());
    }
    @Transactional public void correccion(long orden,Accion r) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.autorizar_correccion(?,?,?)",(rs,n)->null,orden,r.revision(),r.motivo());
    }
    @Transactional public void cierre(long orden,Accion r) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.cerrar_sin_reparacion(?,?,?,?)",(rs,n)->null,orden,r.revision(),r.accion(),r.motivo());
    }
    @Transactional(readOnly=true)
    public JsonNode mantenimientos(UsuarioAutenticado u) {
        return datos("""
            SELECT coalesce(jsonb_agg(x ORDER BY x.fecha,x.id),'[]'::jsonb)::text FROM
              (SELECT m.id,m.revision,m.orden_id orden,m.equipo_id equipo,e.nombre,m.fecha,m.estado,m.motivo,
                m.orden_siguiente "ordenSiguiente",s.nombre sucursal,
                m.fecha<(clock_timestamp() AT TIME ZONE 'America/La_Paz')::date vencido
                FROM orders.recomendaciones_mantenimiento m JOIN orders.equipos_cliente e ON e.id=m.equipo_id
                LEFT JOIN identity.sucursales_cliente s ON s.id=e.sucursal_id
                WHERE m.cliente_id=? ORDER BY m.fecha,m.id LIMIT 500) x
            """,u.id());
    }
    @Transactional public void mantenimiento(long id,Accion r) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.gestionar_mantenimiento(?,?,?,?,?)",(rs,n)->null,id,r.revision(),r.accion(),r.fecha(),r.motivo());
    }
    @Transactional(readOnly=true)
    public InputStream evidencia(UsuarioAutenticado u,long orden,long entrega) throws IOException {
        participante(u,orden);
        var urls=jdbc.queryForList("SELECT evidencia_url FROM orders.entregas WHERE orden_id=? AND id=?",String.class,orden,entrega);
        if(urls.isEmpty() || urls.getFirst()==null) throw new ApiException(HttpStatus.NOT_FOUND,"EVIDENCIA_NO_DISPONIBLE","La evidencia no está disponible.");
        try { return archivos.abrir(urls.getFirst()); }
        catch(java.nio.file.NoSuchFileException e) { throw new ApiException(HttpStatus.NOT_FOUND,"EVIDENCIA_NO_DISPONIBLE","La evidencia no está disponible."); }
    }
    @Transactional
    public long emitir(UsuarioAutenticado u,long orden) {
        participante(u,orden);auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT orders.bloquear_atencion(?)",(rs,n)->null,orden);
        long revision=jdbc.queryForObject("SELECT revision FROM orders.atenciones WHERE orden_id=?",Long.class,orden);
        var existente=jdbc.queryForList("SELECT id FROM orders.informes_servicio WHERE orden_id=? AND revision_atencion=?",Long.class,orden,revision);
        if(!existente.isEmpty()) return existente.getFirst();
        var cabecera=datos("""
            SELECT jsonb_build_object('orden',o.id,'categoria',c.nombre,'estado',o.estado,'creada',o.creado_en,
              'equipo',e.nombre_snapshot,'sucursal',e.sucursal_snapshot,'descripcion',o.descripcion_falla,
              'resultado',a.resultado_cierre,
              'autorizadoBOB',(SELECT total FROM billing.cotizaciones WHERE orden_id=o.id AND estado='aceptada' ORDER BY version DESC LIMIT 1))::text
            FROM orders.ordenes_servicio o JOIN orders.categorias_servicio c ON c.id=o.categoria_id
            JOIN orders.atenciones a ON a.orden_id=o.id LEFT JOIN orders.equipos_orden e ON e.orden_id=o.id WHERE o.id=?
            """,orden);
        boolean definitivo=List.of("finalizado","cancelado").contains(cabecera.path("estado").asString());
        int version=jdbc.queryForObject("SELECT coalesce(max(version),0)+1 FROM orders.informes_servicio WHERE orden_id=?",Integer.class,orden);
        String html=renderizar(cabecera,gestion(u,orden),version,definitivo);
        return jdbc.queryForObject("""
            INSERT INTO orders.informes_servicio(orden_id,version,revision_atencion,definitivo,contenido,emitido_por)
            VALUES(?,?,?,?,?,?) RETURNING id
            """,Long.class,orden,version,revision,definitivo,html,u.id());
    }
    @Transactional(readOnly=true)
    public String informe(UsuarioAutenticado u,long orden,long informe) {
        participante(u,orden);
        var filas=jdbc.queryForList("SELECT contenido FROM orders.informes_servicio WHERE orden_id=? AND id=?",String.class,orden,informe);
        if(filas.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND,"INFORME_NO_DISPONIBLE","El informe no está disponible.");
        return filas.getFirst();
    }
    private String renderizar(JsonNode cabecera,JsonNode gestion,int version,boolean definitivo) {
        var b=new StringBuilder("""
            <!doctype html><html lang="es"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Informe de servicio Fixly</title><style>body{font:16px system-ui;max-width:850px;margin:40px auto;padding:20px;color:#172238}
            h1,h2{color:#154bad}dt{font-weight:bold}dd{margin:0 0 12px;white-space:pre-wrap}article{border:1px solid #ccd5e3;padding:16px;margin:12px 0}
            @media print{body{margin:0}article{break-inside:avoid}}</style><h1>Fixly · Informe de servicio</h1>
            """);
        b.append("<p>").append(definitivo?"Informe final":"PROVISIONAL · Servicio todavía abierto").append(" · Versión ").append(version)
            .append("</p><p>Emitido: ").append(escape(OffsetDateTime.now(ZoneId.of("America/La_Paz")).toString())).append(" · Hora de Bolivia.</p><dl>");
        String[][] campos={{"orden","Orden"},{"categoria","Categoría"},{"estado","Estado"},{"creada","Solicitud registrada"},{"equipo","Equipo"},
            {"sucursal","Sucursal"},{"descripcion","Falla declarada"},{"resultado","Resultado"},{"autorizadoBOB","Importe autorizado (BOB)"}};
        for(var campo:campos) campo(b,campo[1],cabecera.path(campo[0]));
        b.append("</dl>");
        seccion(b,"Visitas",gestion.path("visitas"),new String[][]{{"id","Visita"},{"nombre","Técnico"},{"tipo","Tipo"},{"estado","Estado"},{"inicio","Inicio previsto"},
            {"fin","Fin previsto"},{"trayectoEn","Inicio de trayecto"},{"llegadaEn","Llegada"},{"terminadaEn","Fin"},{"resultado","Resultado"},{"origen","Origen de los tiempos"}});
        seccion(b,"Diagnósticos",gestion.path("diagnosticos"),new String[][]{{"hallazgo","Hallazgo"},{"resultado","Resultado"},{"recomendacion","Recomendación"},
            {"repuesto","Repuesto"},{"responsable","Quién lo consigue"},{"fechaRepuesto","Fecha estimada"}});
        seccion(b,"Entregas y correcciones",gestion.path("entregas"),new String[][]{{"version","Versión"},{"trabajo","Trabajo y materiales declarados"},
            {"entregadoEn","Entrega"},{"conformidad","Conformidad"},{"respuesta","Respuesta del cliente"},{"mantenimiento","Mantenimiento recomendado"}});
        return b.append("<p>Documento operativo privado. No es factura fiscal, comprobante de pago ni documento con firma digital. ")
            .append("Las fechas ISO incluyen su desplazamiento horario. Los datos no registrados se indican expresamente. ")
            .append("Las evidencias se descargan por separado con autenticación.</p></html>").toString();
    }
    private void seccion(StringBuilder b,String titulo,JsonNode filas,String[][] campos) {
        b.append("<h2>").append(titulo).append("</h2>");
        if(filas.isEmpty()) b.append("<p>Sin registros.</p>");
        for(var fila:filas) { b.append("<article><dl>"); for(var c:campos) campo(b,c[1],fila.path(c[0])); b.append("</dl></article>"); }
    }
    private void campo(StringBuilder b,String titulo,JsonNode valor) {
        String texto=valor.isMissingNode() || valor.isNull()?"No registrado":valor.asString();
        if(texto.matches("\\d{4}-\\d{2}-\\d{2}T.*")) {
            try { texto=OffsetDateTime.parse(texto).atZoneSameInstant(ZoneId.of("America/La_Paz"))
                .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))+" (Bolivia)"; }
            catch(java.time.format.DateTimeParseException ignorada) { /* Conservar un texto que no es una fecha ISO. */ }
        }
        b.append("<dt>").append(titulo).append("</dt><dd>").append(escape(texto)).append("</dd>");
    }
    private String escape(String s) { return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;"); }
}
