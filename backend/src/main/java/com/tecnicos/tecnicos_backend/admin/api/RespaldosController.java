package com.tecnicos.tecnicos_backend.admin.api;

import com.tecnicos.tecnicos_backend.admin.application.RespaldosService;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/respaldos")
public class RespaldosController {
    private final RespaldosService servicio;
    public RespaldosController(RespaldosService servicio) { this.servicio=servicio; }
    public record Solicitud(@NotBlank @Size(max=72) String passwordAdmin) {}
    @PostMapping
    public ResponseEntity<byte[]> generar(@AuthenticationPrincipal UsuarioAutenticado actor,
            @Valid @RequestBody Solicitud solicitud) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options","nosniff")
            .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"fixly-base.dump\"")
            .contentType(MediaType.APPLICATION_OCTET_STREAM)
            .body(servicio.generar(actor.id(),solicitud.passwordAdmin()));
    }
}
