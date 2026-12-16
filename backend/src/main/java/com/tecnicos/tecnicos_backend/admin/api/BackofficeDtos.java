package com.tecnicos.tecnicos_backend.admin.api;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/** Contratos de los módulos operativos del backoffice. */
public final class BackofficeDtos {
    private BackofficeDtos() {}

    public record Pagina<T>(List<T> elementos, long total, int pagina, int tamano) {}

    public record Auditoria(long id, String origen, String sujeto, Long sujetoId,
                            String actor, Long actorId, String accion, String motivo,
                            Map<String, Object> detalle, OffsetDateTime creadoEn) {}

    public record NotificacionSistema(long id, long usuarioId, String usuario, Long orden,
                                      String tipo, String mensaje, boolean leido,
                                      OffsetDateTime enviadoEn) {}

}
