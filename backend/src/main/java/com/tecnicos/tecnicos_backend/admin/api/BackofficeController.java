package com.tecnicos.tecnicos_backend.admin.api;

import com.tecnicos.tecnicos_backend.admin.application.BackofficeService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

/** Backoffice local: auditoría, notificaciones y reportes. */
@RestController
@RequestMapping("/api/admin")
public class BackofficeController {
    private final BackofficeService servicio;
    public BackofficeController(BackofficeService servicio) { this.servicio = servicio; }

    private <T> ResponseEntity<T> ok(T datos) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(datos);
    }

    @GetMapping("/auditoria")
    public ResponseEntity<?> auditoria(@RequestParam(required = false) String origen,
                                       @RequestParam(defaultValue = "0") int pagina) {
        return ok(servicio.auditoria(origen, pagina));
    }

    @GetMapping("/notificaciones")
    public ResponseEntity<?> notificaciones(@RequestParam(required = false) String tipo,
                                            @RequestParam(defaultValue = "0") int pagina) {
        return ok(servicio.notificaciones(tipo, pagina));
    }

    @GetMapping(value = "/reportes/ordenes.csv", produces = "text/csv;charset=UTF-8")
    public ResponseEntity<byte[]> reporte(
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta) {
        String csv = servicio.reporteOrdenes(desde, hasta);
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"ordenes.csv\"")
            .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
            .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping(value="/reportes/ordenes.pdf", produces="application/pdf")
    public ResponseEntity<byte[]> pdf(
            @RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate desde,
            @RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate hasta) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"resumen-ordenes.pdf\"")
            .header("X-Content-Type-Options","nosniff")
            .contentType(MediaType.APPLICATION_PDF).body(servicio.reportePdf(desde,hasta));
    }
}
