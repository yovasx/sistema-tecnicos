package com.tecnicos.tecnicos_backend.orders.application;

import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Map;

/** Presentación del snapshot: no consulta la base ni modifica versiones emitidas. */
@Component
public class RenderizadorInformeServicio {
    private static final ZoneId BOLIVIA = ZoneId.of("America/La_Paz");
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final Map<String, String> ETIQUETAS = Map.ofEntries(
        Map.entry("solicitado", "Solicitado"), Map.entry("en_camino", "En trayecto"),
        Map.entry("en_diagnostico", "En diagnóstico"), Map.entry("en_reparacion", "En reparación"),
        Map.entry("finalizado", "Finalizado"), Map.entry("cancelado", "Cancelado"),
        Map.entry("propuesta", "Propuesta pendiente"), Map.entry("programada", "Reserva confirmada"),
        Map.entry("en_atencion", "En atención"), Map.entry("terminada", "Terminada"),
        Map.entry("vencida", "Vencida"), Map.entry("cancelada", "Cancelada"),
        Map.entry("pendiente", "Pendiente de conformidad"), Map.entry("conforme", "Cliente conforme"),
        Map.entry("observado", "Entrega observada"), Map.entry("resuelto_coordinacion", "Resuelto por coordinación"),
        Map.entry("inmediata", "Atención inmediata"), Map.entry("continuacion", "Continuación"),
        Map.entry("reparacion_propuesta", "Reparación propuesta"), Map.entry("falta_repuesto", "Falta repuesto"),
        Map.entry("no_reparable", "Equipo no reparable"), Map.entry("sin_falla", "Sin falla reproducible"),
        Map.entry("otra_especialidad", "Requiere otra especialidad"),
        Map.entry("empresa", "Empresa prestadora"), Map.entry("cliente", "Cliente"),
        Map.entry("reparado", "Reparado"), Map.entry("cancelacion_previa", "Cancelación previa"),
        Map.entry("cliente_ausente", "Cliente ausente"), Map.entry("presupuesto_rechazado", "Presupuesto rechazado"),
        Map.entry("otro_sin_reparacion", "Otra causa sin reparación"));

    public String renderizar(JsonNode cabecera, JsonNode gestion, int version, boolean definitivo,
                             OffsetDateTime emitidoEn) {
        var salida = new StringBuilder("""
            <!doctype html><html lang="es"><head><meta charset="UTF-8">
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Informe de servicio Fixly</title><style>
            body{font:15px system-ui;max-width:850px;margin:32px auto;padding:24px;color:#172238;line-height:1.5}
            header{border-bottom:3px solid #154bad;padding-bottom:16px}h1,h2{color:#154bad}
            h1{margin:0}h2{margin-top:28px}dt{font-weight:600}dd{margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}
            article{border:1px solid #ccd5e3;border-radius:8px;padding:16px;margin:12px 0}
            footer{border-top:1px solid #ccd5e3;margin-top:32px;font-size:12px}
            .estado{font-weight:bold}.nota{color:#46536b}
            @page{margin:18mm}@media print{body{margin:0;padding:0;max-width:none}article{break-inside:avoid}h2{break-after:avoid}}
            </style></head><body><header><h1>Fixly · Informe de servicio</h1>
            """);
        salida.append("<p class=\"estado\">")
            .append(definitivo ? "Informe final · Servicio cerrado" : "PROVISIONAL · Servicio todavía abierto")
            .append(" · Versión ").append(version).append("</p><p>Emitido: ")
            .append(emitidoEn.atZoneSameInstant(BOLIVIA).format(FECHA)).append(" (Bolivia)</p></header><dl>");
        String[][] campos = {{"orden","Orden"},{"categoria","Categoría"},{"estado","Estado de la orden"},
            {"creada","Solicitud registrada"},{"equipo","Equipo"},{"sucursal","Sucursal"},
            {"descripcion","Falla declarada"},{"resultado","Resultado de cierre"},{"autorizadoBOB","Importe autorizado (BOB)"}};
        for (var campo : campos) campo(salida, campo[1], campo[0], cabecera.path(campo[0]));
        salida.append("</dl>");
        seccion(salida, "Visitas y tiempos registrados", gestion.path("visitas"),
            new String[][]{{"id","Visita"},{"nombre","Técnico"},{"tipo","Tipo"},{"estado","Estado"},{"inicio","Inicio previsto"},
                {"fin","Fin previsto"},{"trayectoEn","Inicio de trayecto"},{"llegadaEn","Llegada"},{"terminadaEn","Fin"},
                {"resultado","Resultado"},{"origen","Origen de los tiempos"}});
        seccion(salida, "Diagnósticos y recomendaciones", gestion.path("diagnosticos"),
            new String[][]{{"hallazgo","Hallazgo"},{"resultado","Resultado"},{"recomendacion","Recomendación"},
                {"repuesto","Repuesto"},{"responsable","Quién lo consigue"},{"fechaRepuesto","Fecha estimada"}});
        seccion(salida, "Entregas, observaciones y correcciones", gestion.path("entregas"),
            new String[][]{{"version","Versión"},{"trabajo","Trabajo y materiales declarados"},{"entregadoEn","Entrega"},
                {"conformidad","Conformidad"},{"respuesta","Respuesta del cliente"},{"respondidaEn","Fecha de respuesta"},
                {"mantenimiento","Mantenimiento recomendado"}});
        return salida.append("""
            <footer><p>Documento operativo privado. No es factura fiscal, comprobante de pago ni documento con firma digital.
            El importe es una autorización de trabajo, no un pago. Los datos no registrados se indican expresamente.
            Las evidencias se descargan por separado con autenticación.</p>
            <p>Se conserva el contenido de esta versión. Puedes imprimirlo o guardarlo como PDF desde el navegador.</p></footer>
            </body></html>
            """).toString();
    }

    private void seccion(StringBuilder salida, String titulo, JsonNode filas, String[][] campos) {
        salida.append("<section><h2>").append(titulo).append("</h2>");
        if (filas.isEmpty()) salida.append("<p class=\"nota\">Sin registros.</p>");
        for (var fila : filas) {
            salida.append("<article><dl>");
            for (var campo : campos) campo(salida, campo[1], campo[0], fila.path(campo[0]));
            salida.append("</dl></article>");
        }
        salida.append("</section>");
    }

    private void campo(StringBuilder salida, String titulo, String clave, JsonNode valor) {
        String texto = valor.isMissingNode() || valor.isNull() ? "No registrado" : valor.asString();
        if (clave.equals("autorizadoBOB") && valor.isNumber()) {
            texto = new BigDecimal(valor.asString()).setScale(2, java.math.RoundingMode.HALF_UP).toPlainString() + " BOB";
        } else if (texto.matches("\\d{4}-\\d{2}-\\d{2}T.*")) {
            try {
                texto = OffsetDateTime.parse(texto).atZoneSameInstant(BOLIVIA).format(FECHA) + " (Bolivia)";
            } catch (java.time.format.DateTimeParseException ignorada) {
                // Una referencia histórica no interpretable se conserva como texto.
            }
        } else if (clave.equals("estado") || clave.equals("tipo") || clave.equals("resultado")
                || clave.equals("conformidad") || clave.equals("responsable")) {
            texto = ETIQUETAS.getOrDefault(texto, texto.replace('_', ' '));
        }
        salida.append("<dt>").append(titulo).append("</dt><dd>").append(escape(texto)).append("</dd>");
    }

    private String escape(String texto) {
        return texto.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace("\"", "&quot;").replace("'", "&#39;");
    }
}
