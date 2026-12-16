package com.tecnicos.tecnicos_backend.admin.api;

import com.tecnicos.tecnicos_backend.admin.application.GestionesService;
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
public class GestionesController {
    public record Nueva(@NotNull(message="La clave de la gestión no es válida.") UUID clave,
                        @NotBlank(message="Selecciona el tipo de gestión.") String tipo,
                        @Positive(message="La orden no es válida.") Long orden,
                        @NotBlank(message="Describe la gestión.") @Size(min=10,max=2000,message="Usa entre 10 y 2000 caracteres.") String motivo) {}
    public record Respuesta(@NotNull(message="Actualiza la revisión.") @PositiveOrZero(message="La revisión no es válida.") Long revision,
                            @NotBlank(message="Selecciona un resultado.") String estado,
                            @NotBlank(message="Escribe la respuesta.") @Size(min=10,max=2000,message="Usa entre 10 y 2000 caracteres.") String respuesta,
                            @Positive(message="La orden vinculada no es válida.") Long ordenVinculada) {}
    private final GestionesService servicio;
    public GestionesController(GestionesService servicio) { this.servicio = servicio; }
    private <T> ResponseEntity<T> ok(T datos) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(datos);
    }
    @GetMapping("/api/gestiones")
    public ResponseEntity<?> propias(@AuthenticationPrincipal UsuarioAutenticado usuario,
                                    @RequestParam(defaultValue="0") int pagina,
                                    @RequestParam(required=false) Long orden) {
        return ok(servicio.listar(usuario, false, pagina, orden));
    }
    @PostMapping("/api/gestiones")
    public ResponseEntity<?> crear(@Valid @RequestBody Nueva datos) {
        return ok(Map.of("id",servicio.crear(datos)));
    }
    @GetMapping("/api/admin/gestiones")
    public ResponseEntity<?> administracion(@AuthenticationPrincipal UsuarioAutenticado usuario,
                                           @RequestParam(defaultValue="0") int pagina,
                                           @RequestParam(required=false) Long orden) {
        return ok(servicio.listar(usuario,true,pagina,orden));
    }
    @PostMapping("/api/admin/gestiones/{id}/responder")
    public ResponseEntity<?> responder(@PathVariable long id,@Valid @RequestBody Respuesta datos) {
        servicio.responder(id,datos);
        return ok(Map.of("guardado",true));
    }
}
