package com.tecnicos.tecnicos_backend.geo.api;

import com.tecnicos.tecnicos_backend.geo.application.RutasService;
import com.tecnicos.tecnicos_backend.geo.application.SeguimientoService;
import com.tecnicos.tecnicos_backend.geo.infrastructure.ProveedorRutas;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.*;

@RestController
public class RutasController {
    private final RutasService servicio;
    public RutasController(RutasService servicio) { this.servicio=servicio; }
    public record Solicitud(boolean consentimiento) {}
    @PostMapping("/api/ordenes/{id}/seguimiento/ruta")
    public ResponseEntity<ProveedorRutas.Ruta> calcular(@AuthenticationPrincipal UsuarioAutenticado u,
        @PathVariable long id,@RequestBody Solicitud solicitud,JwtAuthenticationToken autenticacion) {
        Object version=autenticacion.getToken().getClaims().get("versionSesion");
        var acceso=new SeguimientoService.Acceso(u.id(),id,version instanceof Number n?n.longValue():0L,
            autenticacion.getToken().getExpiresAt());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(servicio.calcular(acceso,solicitud.consentimiento()));
    }
}
