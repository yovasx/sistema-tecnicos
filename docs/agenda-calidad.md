# Agenda, capacidad y calidad del servicio

## Alcance

Extiende la gestión local V26–V30 sin incorporar pagos, marketplace ni inventario.
Las migraciones V31–V37 agregan despacho auditable por intento, visitas, horarios,
diagnósticos, entregas versionadas, informes y recomendaciones de mantenimiento.
Las correcciones posteriores usan una migración nueva; no se reescribe una aplicada.

## Modelo del negocio

Una **orden** es el compromiso de servicio y conserva su técnico responsable.
Una **visita** es una intervención concreta. La responsabilidad no implica
ocupación permanente: esperar repuesto o conformidad no debe inmovilizar al técnico.

```mermaid
erDiagram
    ORDEN ||--o{ VISITA : requiere
    TECNICO ||--o{ VISITA : realiza
    TECNICO ||--o{ HORARIO : trabaja
    ORDEN ||--o{ DIAGNOSTICO : registra
    ORDEN ||--o{ ENTREGA : versiona
    ORDEN ||--o{ INFORME : documenta
    EQUIPO ||--o{ ORDEN : conserva_historial
    ORDEN ||--o| RECOMENDACION : origina
    RECOMENDACION o|--o| ORDEN : solicitud_posterior
```

Las relaciones anteriores representan conceptos; los nombres físicos están
en español bajo `orders`, `identity` y `billing`.

### Estado de una visita

```mermaid
stateDiagram-v2
    [*] --> propuesta
    propuesta --> programada: técnico acepta
    propuesta --> cancelada: rechazo o coordinación
    propuesta --> vencida: vence el plazo
    programada --> en_camino: técnico inicia trayecto
    programada --> cancelada: coordinación cancela reserva
    en_camino --> en_atencion: código o llegada excepcional
    en_camino --> terminada: pausa o cierre justificado
    en_atencion --> terminada: pausa, entrega o cierre
```

Una atención inmediata aceptada comienza con visita `en_camino`. Una reserva
futura aceptada asigna responsable, pero la orden sigue `solicitado` hasta iniciar
el trayecto. La continuación no retrocede el diagnóstico o reparación de la orden.

## Reglas de capacidad y agenda

1. Una sola visita en ejecución por técnico y una sola visita pendiente por orden.
2. Reservas de 15 minutos a 8 horas, en un mismo día de Bolivia, hasta 90 días adelante.
3. Coordinación registra la jornada por técnico/día; no se inventan horarios para
   los usuarios existentes. Las reservas deben quedar dentro de esa jornada.
4. El margen inicial entre reservas es 15 minutos. La atención inmediata necesita
   un intervalo previsto de 90 minutos libre de reservas próximas. Coordinación
   puede configurar ambos valores; no se cambian con reservas vigentes.
5. Los intervalos se protegen con exclusión GiST en PostgreSQL y el perfil técnico
   serializa aceptación, inicio y reanudación. No basta una validación en pantalla.
6. La propuesta vence en 30 minutos o al inicio previsto, lo que ocurra antes.
7. El técnico puede iniciar desde 30 minutos antes del inicio hasta el fin previsto;
   se vuelven a comprobar habilitación, jornada, disponibilidad y ocupación.
8. Estar disponible no equivale a tener agenda libre. La atención inmediata usa
   disponibilidad declarada; las reservas requieren una jornada registrada.
9. Una visita que se prolonga no se termina automáticamente. No puede iniciarse otra
   mientras siga activa; coordinación debe cancelar/reprogramar el compromiso afectado.
10. Reprogramar conserva la visita anterior cancelada/terminada y requiere proponer
    y confirmar otra. Una fecha prevista en una pausa no constituye reserva.

El historial de horarios, configuración y visitas se conserva en
`orders.auditoria_agenda`. No se alteran técnico responsable ni asignaciones pasadas.

## Despacho e intentos

- Tres intentos como máximo; 18 destinatarios distintos por intento, hasta 6 por ronda.
- La misma persona no recibe dos envíos dentro del intento.
- Una oferta vencida puede reconsiderarse en otro intento si transcurrieron al menos
  15 minutos desde su envío. Un rechazo explícito no se reenvía automáticamente.
- `orders.envios_asignacion` conserva intento, fechas, respuesta y criterios del envío.
  Las ofertas actuales siguen siendo la proyección compatible para los endpoints antiguos.
- Tomar desde el panel no revive una oferta rechazada/vencida del intento ni evita el cupo.
- Una propuesta de agenda impide nuevos envíos automáticos para esa orden.
- El algoritmo recomienda y envía ofertas; no garantiza que el primer candidato acepte.
  La evaluación actual y el registro histórico se muestran por separado.
- No se exige GPS fuera de un trayecto consentido. Sin muestra reciente no se presume cercanía.

## Diagnóstico y cierre

El diagnóstico registra hallazgo, resultado y recomendación durante una visita en
atención. Puede incluir repuesto, quién lo consigue y fecha estimada. No es un inventario.
Cada registro conserva su versión; no sobrescribe los anteriores.

Los resultados de cierre distinguen reparación, cancelación previa, ausencia,
presupuesto rechazado, equipo no reparable, sin falla reproducible y otra causa.
Los cierres sin reparación usan el estado técnico `cancelado`, acompañado de un
resultado operacional explícito: **no significa que no haya existido una visita**.
Un cierre por no reparable/sin falla exige que el diagnóstico más reciente sea compatible;
una ausencia exige el registro del técnico durante el trayecto; presupuesto
rechazado exige una cotización rechazada.

Entregar y cerrar sin reparación no crean pagos ni cargos. Después de una entrega
no se permite cancelar el trabajo registrado para eludir su conformidad.

## Calidad y subsanación

```mermaid
flowchart LR
    E[Entrega con evidencia] --> R[Cliente revisa]
    R -->|Conforme| F[Finalizada]
    R -->|Observa| C[Coordinación revisa]
    C -->|Autoriza corrección| V[Reanudar o programar visita]
    V --> N[Nueva entrega versionada]
    N --> R
    C -->|Cierre justificado| F
```

Coordinación describe la corrección autorizada. La entrega observada y su evidencia
se conservan en `orders.entregas`; se limpia únicamente la proyección actual para
permitir otra entrega. La nueva visita y entrega requieren capacidad y autorización.
No se agregan costos automáticamente. Una ampliación requiere una nueva cotización
aceptada; corregir no concede permiso para cobrar.

Las órdenes cerradas no se reabren silenciosamente. Garantías contractuales y
reaperturas posteriores requieren otra definición de negocio.

## GPS por visita

`geo.orden_en_trayecto` autoriza la ubicación según la visita activa y la pausa.
Las sesiones y los tickets guardan la visita que los originó; no habilitan un
trayecto posterior. Al llegar/pausar/terminar se cierran sesiones y retiran posiciones.
Se conservan consentimiento, vigencia JWT, límite de precisión y descarga privada.
El código confirma un encuentro declarado, no prueba por sí solo presencia física.

## Informe de servicio

Documento HTML autocontenido, descargable e imprimible (el navegador permite guardar
como PDF). Incluye orden/equipo/sucursal, visitas y tiempos registrados, diagnósticos,
entregas, respuestas e importe autorizado. Distingue provisional y final.

- Emisión autenticada por participante o coordinación.
- Versión vinculada a la revisión de la atención; reemitir la misma revisión no duplica.
- El contenido emitido se conserva, no se vuelve a componer al descargar.
- Texto escapado, sin scripts, enlaces públicos a evidencias ni firma digital ficticia.
- No es factura fiscal ni comprobante de pago.
- Datos anteriores sin tiempos de visita se identifican; no se inventan duraciones.

## Mantenimiento preventivo

Una orden finalizada, vinculada a equipo y con fecha recomendada crea una recomendación.
Una intervención posterior sustituye las recomendaciones pendientes anteriores para
evitar instrucciones contradictorias.

El cliente puede consultar por equipo/sucursal/estado, posponer o descartar con motivo.
Preparar una solicitud abre el wizard; no contrata ni cobra automáticamente. Al confirmar,
el backend vincula la nueva orden al equipo y a la recomendación de forma transaccional.
La clave idempotente incluye ese origen. No se puede vincular una recomendación ajena o ya usada.

El trabajo programado crea una notificación interna cuando faltan hasta siete días
o la recomendación está vencida; registra su emisión para no duplicarla al reiniciar.
No envía push ni correos transaccionales ficticios.

## Indicadores y muestras

La cohorte es la de órdenes creadas en los últimos 30 días; el indicador de solicitudes
sin asignar hace más de 24 h considera todas las fechas y se etiqueta por separado.

| Indicador | Regla |
|---|---|
| Cumplimiento de franja | visitas con llegada dentro de inicio/fin previstos / visitas con horario y llegada |
| Atención promedio | promedio de fin menos llegada de visitas con ambos tiempos y origen registrado |
| Esperas por causa | suma de intervalos de pausa, incluyendo el tramo abierto hasta ahora |
| Observaciones | entregas con observación registrada / entregas con fecha de respuesta |
| Corrección | órdenes con más de una entrega |
| Cierres | órdenes cerradas agrupadas por resultado operacional |

Una pausa termina la visita activa; su espera posterior no se suma a atención efectiva.
No se cuenta como cero un tiempo ausente. Las respuestas de cotización se conservan
en `billing.respuestas_cotizacion` aunque cambie después el estado de la cotización.
No se reconstruyen respuestas antiguas que no hayan quedado registradas.

## API adicional

| Ruta | Acceso |
|---|---|
| `GET /api/agenda?desde&hasta&tecnico` | agenda propia; coordinación puede filtrar todo |
| `POST /api/admin/agenda/{orden}/proponer` | coordinación |
| `PUT /api/admin/agenda/horario` y `/configuracion` | coordinación |
| `POST /api/agenda/visitas/{id}` | técnico destinatario / acciones permitidas de coordinación |
| `GET /api/servicios/{id}/gestion` | participantes o coordinación |
| `POST /api/servicios/{id}/diagnostico` | técnico responsable durante visita |
| `POST /api/admin/agenda/{orden}/{correccion,cierre}` | coordinación |
| `POST /api/servicios/{id}/informes` | participantes o coordinación |
| `GET /api/servicios/{id}/informes/{informe}` | descarga privada |
| `GET /api/servicios/{id}/entregas/{entrega}/evidencia` | descarga privada versionada |
| `GET /api/mantenimientos`, `POST /api/mantenimientos/{id}` | cliente dueño |
| `GET /api/admin/operacion?pagina&estado&busqueda` | cola paginada de coordinación |

Agenda: hasta 31 días por consulta y 500 registros, límite informado. Coordinación:
50 casos por página y total real. Estas lecturas no exponen coordenadas ni contactos.

## Trazabilidad de requisitos

Verificación local de esta entrega: **335 pruebas Java en 42 suites, sin fallos**,
TypeScript y las verificaciones de lenguaje/GPS. **Cuatro recorridos Playwright**
comprueban navegación, informe privado, reserva y corrección con segunda entrega.
El CI repite estas comprobaciones en Linux y Docker.

| Problema | Regla/función | Evidencia |
|---|---|---|
| Reintento sin destinatarios | historial por intento y espera | `PlanificacionTest`, reenvío y rechazo |
| Técnico bloqueado esperando | orden ≠ visita activa | pruebas de pausa, entrega y doble ocupación |
| Reservas superpuestas | exclusión de intervalos + bloqueo | prueba concurrente de reservas |
| Asignación futura parece trayecto | confirmar ≠ iniciar | integración y recorrido web técnico/cliente |
| Entrega observada sin salida | autorización + segunda versión | prueba de corrección y conformidad |
| Cierre ambiguo | diagnóstico y resultado | prueba de cierre sin reparación y sin pagos |
| Documento inconsistente | versión persistida por revisión | privacidad, escape HTML e idempotencia |
| Recordatorio duplicado | emisión persistida | prueba de mantenimiento y reinicio lógico |
| Sidebar roto | sección explícita y fallo inmediato | recorrido web por secciones |

Las pruebas automatizadas no sustituyen la validación de usabilidad con personas.
Ver `validacion-usuarios.md`. GPS físico y Google interactivo conservan sus pendientes.
