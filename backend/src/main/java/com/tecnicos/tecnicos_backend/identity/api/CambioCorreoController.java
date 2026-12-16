package com.tecnicos.tecnicos_backend.identity.api;

import com.tecnicos.tecnicos_backend.identity.application.CambioCorreoService;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/perfil/correo")
public class CambioCorreoController {
    public record Solicitud(@NotBlank(message="Escribe el correo nuevo.") @Email(message="Escribe un correo válido.")
                            @Size(max=150,message="El correo no puede superar 150 caracteres.") String nuevo,
                            @NotBlank(message="Escribe tu contraseña actual.") String password) {}
    public record Confirmacion(@NotNull(message="Solicita una verificación.") UUID solicitud,
                               @NotBlank(message="Escribe el código.") @Pattern(regexp="[0-9]{6}",message="Escribe seis cifras.") String codigo) {}
    private final CambioCorreoService servicio;
    public CambioCorreoController(CambioCorreoService servicio) { this.servicio=servicio; }
    @PostMapping("/solicitar")
    public ResponseEntity<?> solicitar(@AuthenticationPrincipal UsuarioAutenticado usuario,@Valid @RequestBody Solicitud datos) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(Map.of("solicitud",servicio.solicitar(usuario.id(),datos.nuevo(),datos.password())));
    }
    @PostMapping("/confirmar")
    public ResponseEntity<Void> confirmar(@Valid @RequestBody Confirmacion datos) {
        servicio.confirmar(datos.solicitud(),datos.codigo());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
}
