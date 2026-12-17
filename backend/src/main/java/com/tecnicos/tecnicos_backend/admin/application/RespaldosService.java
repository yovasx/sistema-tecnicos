package com.tecnicos.tecnicos_backend.admin.application;

import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.Semaphore;

/** Copia lógica consistente; sin shell, sin restauración y sin archivos públicos persistentes. */
@Service
public class RespaldosService {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder claves;
    private final String url, usuario, password;
    private final Semaphore turno = new Semaphore(1);
    public RespaldosService(JdbcTemplate jdbc, PasswordEncoder claves,
            @Value("${spring.datasource.url}") String url,
            @Value("${spring.datasource.username}") String usuario,
            @Value("${spring.datasource.password}") String password) {
        this.jdbc=jdbc; this.claves=claves; this.url=url; this.usuario=usuario; this.password=password;
    }

    public byte[] generar(long actor, String confirmacion) {
        String hash = jdbc.queryForObject("""
            SELECT password_hash FROM identity.usuarios
            WHERE id=? AND rol='administrador' AND activo AND eliminado_en IS NULL
            """, String.class, actor);
        if (confirmacion == null || confirmacion.getBytes(StandardCharsets.UTF_8).length>72
                || hash == null || !claves.matches(confirmacion, hash))
            throw new ApiException(HttpStatus.FORBIDDEN, "CONFIRMACION_INVALIDA", "La contraseña actual no es correcta.");
        if (!turno.tryAcquire())
            throw new ApiException(HttpStatus.CONFLICT, "RESPALDO_EN_CURSO", "Ya se está generando un respaldo. Inténtalo más tarde.");
        Path archivo=null;
        Process proceso=null;
        Long auditoria=null;
        try {
            // Límite persistente por actor, incluso cuando la generación falla.
            if (jdbc.queryForObject("""
                    SELECT count(*) FROM admin_svc.auditoria_respaldos
                    WHERE actor_id=? AND creado_en>clock_timestamp()-interval '1 minute'
                    """, Long.class, actor)>0)
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RESPALDO_LIMITE", "Espera un minuto antes de solicitar otro respaldo.");
            auditoria=jdbc.queryForObject("""
                INSERT INTO admin_svc.auditoria_respaldos(actor_id,resultado)
                VALUES(?,'iniciado') RETURNING id
                """, Long.class, actor);
            URI destino=URI.create(url.substring("jdbc:".length()));
            archivo=Files.createTempFile("fixly-respaldo-", ".dump");
            var orden=new ProcessBuilder("pg_dump", "--host", destino.getHost(),
                "--port", Integer.toString(destino.getPort()<0 ? 5432 : destino.getPort()),
                "--username", usuario, "--dbname", destino.getPath().substring(1),
                "--format=custom", "--no-owner", "--no-acl", "--no-password",
                "--file", archivo.toString());
            orden.environment().put("PGPASSWORD",password);
            orden.environment().put("PGCONNECT_TIMEOUT","10");
            // El mensaje de pg_dump puede contener detalles internos: no devolverlo ni registrarlo.
            orden.redirectError(ProcessBuilder.Redirect.DISCARD);
            orden.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            proceso=orden.start();
            if (!proceso.waitFor(90, TimeUnit.SECONDS) || proceso.exitValue()!=0
                    || Files.size(archivo)>64L*1024*1024 || Files.size(archivo)==0)
                throw new IllegalStateException("Respaldo no disponible");
            byte[] contenido=Files.readAllBytes(archivo);
            jdbc.update("UPDATE admin_svc.auditoria_respaldos SET resultado='generado',bytes=? WHERE id=?",
                contenido.length,auditoria);
            return contenido;
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            if (auditoria!=null)
                jdbc.update("UPDATE admin_svc.auditoria_respaldos SET resultado='fallido' WHERE id=?",auditoria);
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "RESPALDO_NO_DISPONIBLE",
                "No pudimos generar el respaldo. Verifica que PostgreSQL y pg_dump estén disponibles.");
        } finally {
            if (proceso!=null && proceso.isAlive()) {
                proceso.destroyForcibly();
                try { proceso.waitFor(5,TimeUnit.SECONDS); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            }
            if (archivo!=null) try { Files.deleteIfExists(archivo); } catch (java.io.IOException ignored) { }
            turno.release();
        }
    }
}
