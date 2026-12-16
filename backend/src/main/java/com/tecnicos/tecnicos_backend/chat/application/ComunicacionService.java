package com.tecnicos.tecnicos_backend.chat.application;

import com.tecnicos.tecnicos_backend.shared.persistence.AuditoriaContexto;
import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import com.tecnicos.tecnicos_backend.orders.api.SolicitudesDtos.Pagina;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class ComunicacionService {
    private final JdbcTemplate jdbc;
    private final AuditoriaContexto auditoria;
    public ComunicacionService(JdbcTemplate jdbc,AuditoriaContexto auditoria) { this.jdbc=jdbc; this.auditoria=auditoria; }
    public record Notificacion(long id,Long orden,String tipo,String mensaje,boolean leido,OffsetDateTime enviadoEn) {}
    public record Mensaje(long id,boolean propio,String tipo,String contenido,boolean contieneContacto,OffsetDateTime enviadoEn,OffsetDateTime leidoEn) {}
    public record Conversacion(boolean abierta,String participante,List<Mensaje> mensajes,boolean hayAnteriores) {}
    public record Resumen(long orden,String categoria,String participante,boolean abierta,long noLeidos,OffsetDateTime actualizadoEn) {}
    public record ResumenNotificaciones(long pendientes, long ultima) {}
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public ResumenNotificaciones resumenNotificaciones(long usuario) {
        return jdbc.queryForObject("""
            SELECT count(*) FILTER (WHERE NOT leido), coalesce(max(id),0)
            FROM notification.notificaciones WHERE usuario_id=?
            """,(r,n)->new ResumenNotificaciones(r.getLong(1),r.getLong(2)),usuario);
    }
    @Transactional
    public void leerHasta(long usuario,long hasta) {
        // Marca solo lo que la cuenta ya había recibido; no alcanza avisos futuros.
        if(hasta<=0 || !Boolean.TRUE.equals(jdbc.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM notification.notificaciones WHERE usuario_id=? AND id=?)",
            Boolean.class,usuario,hasta))) throw ausente();
        jdbc.update("UPDATE notification.notificaciones SET leido=true WHERE usuario_id=? AND id<=? AND NOT leido",usuario,hasta);
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Pagina<Resumen> conversaciones(long usuario,int pagina) {
        if(pagina<0 || pagina>100000) throw new ApiException(HttpStatus.BAD_REQUEST,"PAGINA_INVALIDA","La página no es válida.");
        long total=jdbc.queryForObject("SELECT count(*) FROM chat.conversaciones WHERE ? IN (cliente_id,tecnico_id)",Long.class,usuario);
        var datos=jdbc.query("""
            SELECT c.orden_id,cat.nombre categoria,c.abierta,
              CASE WHEN u.eliminado_en IS NULL THEN concat_ws(' ',u.nombre,u.apellido) ELSE 'Cuenta no disponible' END participante,
              (SELECT count(*) FROM chat.mensajes m WHERE m.conversacion_id=c.id AND m.emisor_id<>? AND m.leido_en IS NULL) no_leidos,
              coalesce((SELECT max(m.enviado_en) FROM chat.mensajes m WHERE m.conversacion_id=c.id),c.creada_en) actualizado_en
            FROM chat.conversaciones c JOIN orders.ordenes_servicio o ON o.id=c.orden_id
            JOIN orders.categorias_servicio cat ON cat.id=o.categoria_id
            JOIN identity.usuarios u ON u.id=CASE WHEN c.cliente_id=? THEN c.tecnico_id ELSE c.cliente_id END
            WHERE ? IN (c.cliente_id,c.tecnico_id)
            ORDER BY actualizado_en DESC,c.id DESC LIMIT 20 OFFSET ?
            """,(r,n)->new Resumen(r.getLong("orden_id"),r.getString("categoria"),r.getString("participante"),
                r.getBoolean("abierta"),r.getLong("no_leidos"),r.getObject("actualizado_en",OffsetDateTime.class)),
            usuario,usuario,usuario,pagina*20);
        return new Pagina<>(datos,total,pagina,20);
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Pagina<Notificacion> notificaciones(long usuario,int pagina) {
        if(pagina<0 || pagina>100000) throw new ApiException(HttpStatus.BAD_REQUEST,"PAGINA_INVALIDA","La página no es válida.");
        long total=jdbc.queryForObject("SELECT count(*) FROM notification.notificaciones WHERE usuario_id=?",Long.class,usuario);
        var datos=jdbc.query("""
            SELECT id,orden_id,tipo::text,mensaje,leido,enviado_en FROM notification.notificaciones
            WHERE usuario_id=? ORDER BY id DESC LIMIT 20 OFFSET ?
            """,(r,n)->new Notificacion(r.getLong(1),r.getObject(2,Long.class),r.getString(3),r.getString(4),
                r.getBoolean(5),r.getObject(6,OffsetDateTime.class)),usuario,pagina*20);
        return new Pagina<>(datos,total,pagina,20);
    }
    @Transactional public void leer(long usuario,long id) {
        auditoria.aplicarEnTransaccion();
        if(jdbc.update("UPDATE notification.notificaciones SET leido=true WHERE id=? AND usuario_id=?",id,usuario)==0) throw ausente();
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Conversacion mensajes(long usuario,long orden,long antes) {
        if(antes<0) throw new ApiException(HttpStatus.BAD_REQUEST,"PAGINA_INVALIDA","La página no es válida.");
        var conversaciones=jdbc.queryForList("""
            SELECT abierta FROM chat.conversaciones WHERE orden_id=? AND ? IN (cliente_id,tecnico_id)
            """,Boolean.class,orden,usuario);
        if(conversaciones.isEmpty()) throw ausente();
        var mensajes=jdbc.query("""
            SELECT m.id,m.emisor_id=? propio,m.tipo::text,m.contenido,m.contiene_contacto,m.enviado_en,m.leido_en
            FROM chat.mensajes m JOIN chat.conversaciones c ON c.id=m.conversacion_id
            WHERE c.orden_id=? AND (?=0 OR m.id<?) ORDER BY m.id DESC LIMIT 51
            """,(r,n)->new Mensaje(r.getLong(1),r.getBoolean(2),r.getString(3),
                r.getString(3).equals("imagen")?"Archivo adjunto anterior":r.getString(4),
                r.getBoolean(5),r.getObject(6,OffsetDateTime.class),r.getObject(7,OffsetDateTime.class)),usuario,orden,antes,antes);
        boolean mas=mensajes.size()>50;
        String participante=jdbc.queryForObject("""
            SELECT CASE WHEN u.eliminado_en IS NULL THEN concat_ws(' ',u.nombre,u.apellido) ELSE 'Cuenta no disponible' END
            FROM chat.conversaciones c JOIN identity.usuarios u
              ON u.id=CASE WHEN c.cliente_id=? THEN c.tecnico_id ELSE c.cliente_id END WHERE c.orden_id=?
            """,String.class,usuario,orden);
        return new Conversacion(conversaciones.getFirst(),participante,mensajes.stream().limit(50).toList().reversed(),mas);
    }
    /** Confirmación explícita hasta un mensaje de esta conversación; nunca los posteriores ni los propios. */
    @Transactional public void leerMensajes(long usuario,long orden,long hasta) {
        var conversaciones=jdbc.queryForList("""
            SELECT id FROM chat.conversaciones WHERE orden_id=? AND ? IN (cliente_id,tecnico_id) FOR UPDATE
            """,Long.class,orden,usuario);
        if(conversaciones.isEmpty()) throw ausente();
        long conversacion=conversaciones.getFirst();
        if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM chat.mensajes WHERE conversacion_id=? AND id=?)",
            Boolean.class,conversacion,hasta))) throw ausente();
        jdbc.update("""
            UPDATE chat.mensajes SET leido_en=coalesce(leido_en,clock_timestamp()),entregado_en=coalesce(entregado_en,clock_timestamp())
            WHERE conversacion_id=? AND id<=? AND emisor_id<>? AND leido_en IS NULL
            """,conversacion,hasta,usuario);
    }
    @Transactional public long enviar(long orden,UUID clave,String contenido) {
        auditoria.aplicarEnTransaccion();
        return jdbc.queryForObject("SELECT chat.enviar_mensaje_propio(?,?::uuid,?)",Long.class,orden,clave.toString(),contenido);
    }
    private ApiException ausente() { return new ApiException(HttpStatus.NOT_FOUND,"CONVERSACION_NO_DISPONIBLE","El contenido no está disponible."); }
}
