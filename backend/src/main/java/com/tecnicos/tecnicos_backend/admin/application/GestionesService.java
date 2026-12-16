package com.tecnicos.tecnicos_backend.admin.application;

import com.tecnicos.tecnicos_backend.admin.api.GestionesController.*;
import com.tecnicos.tecnicos_backend.identity.domain.RolUsuario;
import com.tecnicos.tecnicos_backend.orders.api.SolicitudesDtos.Pagina;
import com.tecnicos.tecnicos_backend.shared.persistence.AuditoriaContexto;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

import java.time.OffsetDateTime;
import java.util.List;

@Service
public class GestionesService {
    public record Evento(String estado,String respuesta,Long ordenVinculada,OffsetDateTime creadoEn) {}
    public record Gestion(long id,long usuario,String tipo,Long orden,String solicitante,String motivo,String estado,long revision,
                          String respuesta,Long ordenVinculada,OffsetDateTime creadaEn,List<Evento> eventos) {}
    private final JdbcTemplate jdbc;
    private final AuditoriaContexto auditoria;
    public GestionesService(JdbcTemplate jdbc,AuditoriaContexto auditoria) { this.jdbc=jdbc;this.auditoria=auditoria; }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Pagina<Gestion> listar(UsuarioAutenticado usuario,boolean administracion,int pagina,Long orden) {
        if(pagina<0 || pagina>100000) throw new ApiException(HttpStatus.BAD_REQUEST,"PAGINA_INVALIDA","La página no es válida.");
        if(administracion && usuario.rol()!=RolUsuario.administrador)
            throw new ApiException(HttpStatus.FORBIDDEN,"PERMISO_INSUFICIENTE","Solo coordinación puede consultar la cola.");
        String condicion=" WHERE (? OR g.usuario_id=?) AND (?::bigint IS NULL OR g.orden_id=?) ";
        long total=jdbc.queryForObject("SELECT count(*) FROM admin_svc.gestiones g"+condicion,
            Long.class,administracion,usuario.id(),orden,orden);
        var filas=jdbc.query("""
            SELECT g.*,CASE WHEN u.eliminado_en IS NULL THEN concat_ws(' ',u.nombre,u.apellido)
                ELSE 'Cuenta no disponible' END solicitante
            FROM admin_svc.gestiones g JOIN identity.usuarios u ON u.id=g.usuario_id
            """+condicion+"""
            ORDER BY (g.estado IN ('pendiente','en_revision')) DESC,g.id DESC LIMIT 20 OFFSET ?
            """,(r,n)->new Gestion(r.getLong("id"),r.getLong("usuario_id"),r.getString("tipo"),r.getObject("orden_id",Long.class),
                r.getString("solicitante"),r.getString("motivo"),r.getString("estado"),r.getLong("revision"),
                r.getString("respuesta"),r.getObject("orden_vinculada",Long.class),
                r.getObject("creada_en",OffsetDateTime.class),eventos(r.getLong("id"))),
            administracion,usuario.id(),orden,orden,pagina*20);
        return new Pagina<>(filas,total,pagina,20);
    }
    private List<Evento> eventos(long id) {
        return jdbc.query("""
            SELECT estado,respuesta,orden_vinculada,creado_en FROM admin_svc.eventos_gestion
            WHERE gestion_id=? ORDER BY id
            """,(r,n)->new Evento(r.getString(1),r.getString(2),r.getObject(3,Long.class),
                r.getObject(4,OffsetDateTime.class)),id);
    }
    @Transactional
    public long crear(Nueva datos) {
        auditoria.aplicarEnTransaccion();
        return jdbc.queryForObject("SELECT admin_svc.crear_gestion(?,?,?,?)",Long.class,
            datos.clave(),datos.tipo(),datos.orden(),datos.motivo());
    }
    @Transactional
    public void responder(long id,Respuesta datos) {
        auditoria.aplicarEnTransaccion();
        jdbc.queryForObject("SELECT admin_svc.responder_gestion(?,?,?,?,?)",(r,n)->null,
            id,datos.revision(),datos.estado(),datos.respuesta(),datos.ordenVinculada());
    }
}
