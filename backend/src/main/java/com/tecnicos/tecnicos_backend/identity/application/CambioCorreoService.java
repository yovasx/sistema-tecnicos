package com.tecnicos.tecnicos_backend.identity.application;

import com.tecnicos.tecnicos_backend.shared.mail.ServicioEmail;
import com.tecnicos.tecnicos_backend.shared.persistence.AuditoriaContexto;
import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Locale;
import java.util.UUID;

@Service
public class CambioCorreoService {
    private final JdbcTemplate jdbc;
    private final AuditoriaContexto auditoria;
    private final PasswordEncoder claves;
    private final ServicioEmail correo;
    private final SecureRandom azar = new SecureRandom();
    public CambioCorreoService(JdbcTemplate jdbc,AuditoriaContexto auditoria,PasswordEncoder claves,ServicioEmail correo) {
        this.jdbc=jdbc;this.auditoria=auditoria;this.claves=claves;this.correo=correo;
    }
    @Transactional(noRollbackFor=ApiException.class)
    public UUID solicitar(long usuario,String nuevo,String password) {
        auditoria.aplicarEnTransaccion();
        var hashes=jdbc.queryForList("""
            SELECT password_hash FROM identity.usuarios WHERE id=? AND activo AND eliminado_en IS NULL FOR UPDATE
            """,String.class,usuario);
        if(hashes.isEmpty() || hashes.getFirst()==null || password.getBytes(StandardCharsets.UTF_8).length>72
            || !claves.matches(password,hashes.getFirst())) throw new ApiException(HttpStatus.BAD_REQUEST,
                "PASSWORD_ACTUAL_INVALIDA","La contraseña actual no es correcta.");
        UUID id=UUID.randomUUID();
        String codigo="%06d".formatted(azar.nextInt(1000000));
        jdbc.queryForObject("SELECT identity.solicitar_cambio_correo(?,?,?)",(r,n)->null,id,nuevo,codigo);
        try { correo.enviarCambioCorreo(nuevo.trim().toLowerCase(Locale.ROOT),codigo); }
        catch(RuntimeException fallo) {
            jdbc.update("UPDATE identity.cambios_correo SET consumido=true WHERE id=?",id);
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,"CORREO_NO_DISPONIBLE",
                "No pudimos enviar la verificación. Tu correo no cambió. Reintenta después de 60 segundos.");
        }
        return id;
    }
    @Transactional(noRollbackFor=ApiException.class)
    public void confirmar(UUID solicitud,String codigo) {
        auditoria.aplicarEnTransaccion();
        if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT identity.confirmar_cambio_correo(?,?)",
            Boolean.class,solicitud,codigo))) throw new ApiException(HttpStatus.BAD_REQUEST,"CODIGO_NO_VALIDO",
                "El código no es válido, venció o alcanzó cinco intentos. Solicita una nueva verificación.");
    }
}
