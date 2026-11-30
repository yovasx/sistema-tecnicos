package com.tecnicos.tecnicos_backend.orders.api;

import com.tecnicos.tecnicos_backend.orders.application.PlanificacionService;
import com.tecnicos.tecnicos_backend.shared.security.UsuarioAutenticado;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.io.IOException;
import java.time.*;
import java.util.Map;

@RestController
public class PlanificacionController {
    public record Accion(@NotNull(message="Actualiza la revisión.") @PositiveOrZero(message="La revisión no es válida.") Long revision,
        @NotBlank(message="Selecciona una acción.") String accion,
        @NotBlank(message="Escribe el motivo.") @Size(min=10,max=1000,message="Usa entre 10 y 1000 caracteres.") String motivo,LocalDate fecha) {}
    public record Propuesta(@NotNull(message="Selecciona un técnico.") @Positive(message="El técnico no es válido.") Long tecnico,
        @NotNull(message="Actualiza la revisión.") @PositiveOrZero(message="La revisión no es válida.") Long revision,
        @NotNull(message="Indica el inicio.") OffsetDateTime inicio,@NotNull(message="Indica el fin.") OffsetDateTime fin,
        @NotBlank(message="Escribe el motivo.") @Size(min=10,max=1000,message="Usa entre 10 y 1000 caracteres.") String motivo) {}
    public record Horario(@NotNull(message="Selecciona un técnico.") @Positive(message="El técnico no es válido.") Long tecnico,
        @Min(value=1,message="Selecciona un día de lunes a domingo.") @Max(value=7,message="Selecciona un día de lunes a domingo.") int dia,
        @NotNull(message="Indica la entrada.") LocalTime desde,@NotNull(message="Indica la salida.") LocalTime hasta) {}
    public record Configuracion(@Min(value=0,message="El margen no puede ser negativo.") @Max(value=120,message="Usa hasta 120 minutos.") int margenMinutos,
        @Min(value=15,message="Usa al menos 15 minutos.") @Max(value=480,message="Usa hasta 480 minutos.") int duracionInmediataMinutos,
        @NotBlank(message="Escribe el motivo.") @Size(min=10,max=1000,message="Usa entre 10 y 1000 caracteres.") String motivo) {}
    public record Diagnostico(@NotNull(message="Actualiza la revisión.") @PositiveOrZero(message="La revisión no es válida.") Long revision,
        @NotBlank(message="Describe el hallazgo.") @Size(min=20,max=2000,message="Usa entre 20 y 2000 caracteres.") String hallazgo,
        @NotBlank(message="Selecciona el resultado.") String resultado,
        @NotBlank(message="Escribe la recomendación.") @Size(min=10,max=2000,message="Usa entre 10 y 2000 caracteres.") String recomendacion,
        @Size(max=500,message="Usa hasta 500 caracteres para el repuesto.") String repuesto,String responsable,LocalDate fechaRepuesto) {}
    private final PlanificacionService servicio;
    public PlanificacionController(PlanificacionService servicio) { this.servicio=servicio; }
    private <T> ResponseEntity<T> ok(T r) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(r); }
    @GetMapping("/api/agenda")
    public ResponseEntity<?> agenda(@AuthenticationPrincipal UsuarioAutenticado u,
        @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate desde,
        @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate hasta,
        @RequestParam(required=false) Long tecnico) { return ok(servicio.agenda(u,desde,hasta,tecnico)); }
    @GetMapping("/api/servicios/{id}/gestion")
    public ResponseEntity<?> gestion(@AuthenticationPrincipal UsuarioAutenticado u,@PathVariable long id) { return ok(servicio.gestion(u,id)); }
    @PostMapping("/api/admin/agenda/{id}/proponer")
    public ResponseEntity<?> proponer(@PathVariable long id,@Valid @RequestBody Propuesta r) { return ok(Map.of("id",servicio.proponer(id,r))); }
    @PutMapping("/api/admin/agenda/horario")
    public ResponseEntity<?> horario(@Valid @RequestBody Horario r) { servicio.horario(r); return ok(Map.of("guardado",true)); }
    @PutMapping("/api/admin/agenda/configuracion")
    public ResponseEntity<?> configuracion(@Valid @RequestBody Configuracion r) { servicio.configuracion(r); return ok(Map.of("guardado",true)); }
    @PostMapping("/api/agenda/visitas/{id}")
    public ResponseEntity<?> visita(@PathVariable long id,@Valid @RequestBody Accion r) { servicio.visita(id,r); return ok(Map.of("guardado",true)); }
    @PostMapping("/api/servicios/{id}/diagnostico")
    public ResponseEntity<?> diagnostico(@PathVariable long id,@Valid @RequestBody Diagnostico r) { return ok(Map.of("id",servicio.diagnostico(id,r))); }
    @PostMapping("/api/admin/agenda/{id}/correccion")
    public ResponseEntity<?> correccion(@PathVariable long id,@Valid @RequestBody Accion r) { servicio.correccion(id,r); return ok(Map.of("guardado",true)); }
    @PostMapping("/api/admin/agenda/{id}/cierre")
    public ResponseEntity<?> cierre(@PathVariable long id,@Valid @RequestBody Accion r) { servicio.cierre(id,r); return ok(Map.of("guardado",true)); }
    @GetMapping("/api/mantenimientos")
    public ResponseEntity<?> mantenimientos(@AuthenticationPrincipal UsuarioAutenticado u) { return ok(servicio.mantenimientos(u)); }
    @PostMapping("/api/mantenimientos/{id}")
    public ResponseEntity<?> mantenimiento(@PathVariable long id,@Valid @RequestBody Accion r) { servicio.mantenimiento(id,r); return ok(Map.of("guardado",true)); }
    @PostMapping("/api/servicios/{id}/informes")
    public ResponseEntity<?> emitir(@AuthenticationPrincipal UsuarioAutenticado u,@PathVariable long id) { return ok(Map.of("id",servicio.emitir(u,id))); }
    @GetMapping("/api/servicios/{id}/informes/{informe}")
    public ResponseEntity<String> informe(@AuthenticationPrincipal UsuarioAutenticado u,@PathVariable long id,@PathVariable long informe) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType("text/html;charset=UTF-8"))
            .header("Content-Security-Policy","sandbox; default-src 'none'; style-src 'unsafe-inline'")
            .header("X-Content-Type-Options","nosniff").header(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=\"informe-"+id+"-"+informe+".html\"").body(servicio.informe(u,id,informe));
    }
    @GetMapping("/api/servicios/{id}/entregas/{entrega}/evidencia")
    public ResponseEntity<org.springframework.core.io.InputStreamResource> evidencia(@AuthenticationPrincipal UsuarioAutenticado u,
        @PathVariable long id,@PathVariable long entrega) throws IOException {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_OCTET_STREAM)
            .header("X-Content-Type-Options","nosniff").header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"evidencia-entrega.bin\"")
            .body(new org.springframework.core.io.InputStreamResource(servicio.evidencia(u,id,entrega)));
    }
}
