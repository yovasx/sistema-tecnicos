package com.tecnicos.tecnicos_backend.reputation.application;

import com.tecnicos.tecnicos_backend.identity.domain.RolUsuario;
import com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Calificar;
import com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Creada;
import com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Recibida;
import com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Resumen;
import com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Fila;
import com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Estado;
import com.tecnicos.tecnicos_backend.orders.api.SolicitudesDtos.Pagina;
import com.tecnicos.tecnicos_backend.shared.persistence.AuditoriaContexto;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;

/**
 * Reputación del cliente y del técnico.
 *
 * <p>Las calificaciones se insertan solo a través de
 * {@code reputation.calificar}, que valida en la base que el actor sea parte de
 * la orden finalizada y que el destinatario sea la contraparte. El promedio se
 * mantiene en un índice por trigger, nunca se recalcula en Java.</p>
 */
@Service
public class ReputacionService {

    private static final int ULTIMAS = 20;

    private final JdbcTemplate jdbc;
    private final AuditoriaContexto auditoria;

    public ReputacionService(JdbcTemplate jdbc, AuditoriaContexto auditoria) {
        this.jdbc = jdbc;
        this.auditoria = auditoria;
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Resumen propio(UsuarioAutenticado usuario) {
        long id = usuario.id();
        // El resumen se agrega desde las calificaciones: siempre coincide con lo
        // que el usuario ve, sin depender de índices calculados para el matching.
        var fila = jdbc.queryForMap("""
            SELECT COALESCE(round(avg(puntaje),2),0)::float8 AS promedio, count(*) AS total
            FROM reputation.calificaciones WHERE calificado_id=?
            """, id);
        long finalizadas = 0;
        long canceladas = 0;
        if (usuario.rol() == RolUsuario.cliente) {
            finalizadas = jdbc.queryForObject("""
                SELECT count(*) FROM orders.ordenes_servicio
                WHERE cliente_id=? AND estado='finalizado'
                """, Long.class, id);
            canceladas = jdbc.queryForObject("""
                SELECT count(*) FROM orders.ordenes_servicio
                WHERE cliente_id=? AND estado='cancelado'
                """, Long.class, id);
        } else if (usuario.rol() == RolUsuario.tecnico) {
            finalizadas = jdbc.queryForObject("""
                SELECT count(*) FROM orders.ordenes_servicio
                WHERE tecnico_id=? AND estado='finalizado'
                """, Long.class, id);
            canceladas = jdbc.queryForObject("""
                SELECT count(*) FROM orders.ordenes_servicio WHERE tecnico_id=? AND estado='cancelado'
                """,Long.class,id);
        }
        var recibidas = jdbc.query("""
            SELECT c.id,c.puntaje,c.comentario,c.registrado_en,cat.nombre AS categoria,
                NULLIF(split_part(coalesce(u.nombre,''),' ',1),'') AS autor
            FROM reputation.calificaciones c
            JOIN orders.ordenes_servicio o ON o.id=c.orden_id
            JOIN orders.categorias_servicio cat ON cat.id=o.categoria_id
            LEFT JOIN identity.usuarios u ON u.id=c.calificador_id AND u.eliminado_en IS NULL
            WHERE c.calificado_id=?
            ORDER BY c.registrado_en DESC, c.id DESC LIMIT ?
            """,(r,n)->new Recibida(r.getLong("id"),r.getShort("puntaje"),r.getString("comentario"),
                r.getString("categoria"),r.getString("autor"),
                r.getObject("registrado_en",OffsetDateTime.class)),id,ULTIMAS);
        long pendientes=jdbc.queryForObject("""
            SELECT count(*) FROM orders.ordenes_servicio o
            WHERE o.estado='finalizado' AND o.tecnico_id IS NOT NULL AND ? IN (o.cliente_id,o.tecnico_id)
              AND NOT EXISTS(SELECT 1 FROM reputation.calificaciones c WHERE c.orden_id=o.id AND c.calificador_id=?)
            """,Long.class,id,id);
        long emitidas=jdbc.queryForObject("SELECT count(*) FROM reputation.calificaciones WHERE calificador_id=?",Long.class,id);
        var distribucion=jdbc.query("""
            SELECT s.puntaje,count(c.id) cantidad FROM generate_series(1,5) s(puntaje)
            LEFT JOIN reputation.calificaciones c ON c.puntaje=s.puntaje AND c.calificado_id=?
            GROUP BY s.puntaje ORDER BY s.puntaje DESC
            """,(r,n)->new com.tecnicos.tecnicos_backend.reputation.api.ReputacionDtos.Distribucion(
                r.getInt("puntaje"),r.getLong("cantidad")),id);
        return new Resumen(((Number)fila.get("promedio")).doubleValue(),
            ((Number)fila.get("total")).longValue(),finalizadas,canceladas,recibidas,pendientes,emitidas,distribucion);
    }

    /** Bandeja privada; el usuario siempre proviene del JWT, nunca de un filtro externo. */
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Pagina<Fila> calificaciones(UsuarioAutenticado usuario,String tipo,int pagina) {
        participante(usuario);
        if(pagina<0 || pagina>100000) throw new ApiException(HttpStatus.BAD_REQUEST,"PAGINA_INVALIDA","La página no es válida.");
        if(!java.util.Set.of("pendientes","recibidas","emitidas").contains(tipo))
            throw new ApiException(HttpStatus.BAD_REQUEST,"FILTRO_INVALIDO","Selecciona pendientes, recibidas o emitidas.");
        long id=usuario.id();
        if(tipo.equals("pendientes")) {
            String condicion="""
                FROM orders.ordenes_servicio o
                WHERE o.estado='finalizado' AND o.tecnico_id IS NOT NULL AND ? IN (o.cliente_id,o.tecnico_id)
                  AND NOT EXISTS(SELECT 1 FROM reputation.calificaciones c WHERE c.orden_id=o.id AND c.calificador_id=?)
                """;
            long total=jdbc.queryForObject("SELECT count(*) "+condicion,Long.class,id,id);
            var datos=jdbc.query("""
                SELECT o.id orden,cat.nombre categoria,
                  CASE WHEN u.eliminado_en IS NULL THEN concat_ws(' ',u.nombre,u.apellido) ELSE 'Cuenta no disponible' END contraparte,
                  o.finalizado_en
                FROM orders.ordenes_servicio o JOIN orders.categorias_servicio cat ON cat.id=o.categoria_id
                JOIN identity.usuarios u ON u.id=CASE WHEN o.cliente_id=? THEN o.tecnico_id ELSE o.cliente_id END
                WHERE o.estado='finalizado' AND o.tecnico_id IS NOT NULL AND ? IN (o.cliente_id,o.tecnico_id)
                  AND NOT EXISTS(SELECT 1 FROM reputation.calificaciones c WHERE c.orden_id=o.id AND c.calificador_id=?)
                ORDER BY o.finalizado_en DESC NULLS LAST,o.id DESC LIMIT 20 OFFSET ?
                """,(r,n)->new Fila(r.getLong("orden"),r.getString("categoria"),r.getString("contraparte"),null,null,
                    r.getObject("finalizado_en",OffsetDateTime.class)),id,id,id,pagina*20);
            return new Pagina<>(datos,total,pagina,20);
        }
        // Los fragmentos son constantes elegidas por el filtro validado, no SQL del cliente.
        String columna=tipo.equals("recibidas")?"calificado_id":"calificador_id";
        String contraparte=tipo.equals("recibidas")?"calificador_id":"calificado_id";
        long total=jdbc.queryForObject("SELECT count(*) FROM reputation.calificaciones WHERE "+columna+"=?",Long.class,id);
        var datos=jdbc.query("""
            SELECT c.orden_id,cat.nombre categoria,c.puntaje,c.comentario,c.registrado_en,
              CASE WHEN u.eliminado_en IS NULL THEN concat_ws(' ',u.nombre,u.apellido) ELSE 'Cuenta no disponible' END contraparte
            FROM reputation.calificaciones c JOIN orders.ordenes_servicio o ON o.id=c.orden_id
            JOIN orders.categorias_servicio cat ON cat.id=o.categoria_id
            JOIN identity.usuarios u ON u.id=c.%s WHERE c.%s=?
            ORDER BY c.registrado_en DESC,c.id DESC LIMIT 20 OFFSET ?
            """.formatted(contraparte,columna),(r,n)->new Fila(r.getLong("orden_id"),r.getString("categoria"),
                r.getString("contraparte"),r.getShort("puntaje"),r.getString("comentario"),
                r.getObject("registrado_en",OffsetDateTime.class)),id,pagina*20);
        return new Pagina<>(datos,total,pagina,20);
    }

    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Estado estado(UsuarioAutenticado usuario,long orden) {
        participante(usuario);
        var datos=jdbc.query("""
            SELECT o.id,o.estado='finalizado' AND o.tecnico_id IS NOT NULL AND c.id IS NULL permitida,c.puntaje,c.comentario
            FROM orders.ordenes_servicio o LEFT JOIN reputation.calificaciones c ON c.orden_id=o.id AND c.calificador_id=?
            WHERE o.id=? AND ? IN (o.cliente_id,o.tecnico_id)
            """,(r,n)->new Estado(r.getLong("id"),r.getBoolean("permitida"),r.getObject("puntaje",Short.class),r.getString("comentario")),
            usuario.id(),orden,usuario.id());
        if(datos.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND,"CALIFICACION_NO_DISPONIBLE","La calificación no está disponible.");
        return datos.getFirst();
    }
    private void participante(UsuarioAutenticado usuario) {
        if(usuario.rol()!=RolUsuario.cliente && usuario.rol()!=RolUsuario.tecnico)
            throw new ApiException(HttpStatus.FORBIDDEN,"CALIFICACION_NO_PERMITIDA","Las calificaciones corresponden a los participantes del servicio.");
    }

    @Transactional
    public Creada calificar(long ordenId, Calificar datos) {
        auditoria.aplicarEnTransaccion();
        var actor=auditoria.usuarioActual();
        if(actor==null || jdbc.queryForList("""
            SELECT id FROM identity.usuarios WHERE id=? AND activo AND eliminado_en IS NULL FOR SHARE
            """,Long.class,actor).isEmpty())
            throw new ApiException(HttpStatus.FORBIDDEN,"CUENTA_NO_DISPONIBLE","La cuenta no está disponible.");
        Long id = jdbc.queryForObject("SELECT reputation.calificar(?::bigint,?::smallint,?::text)",Long.class,
            ordenId,datos.puntaje(),datos.comentario());
        return new Creada(id, datos.puntaje().shortValue());
    }
}
