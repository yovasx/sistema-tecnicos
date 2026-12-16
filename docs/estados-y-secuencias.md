# Estados y secuencias de Fixly

Los estados persistentes y sus reglas se definen en Flyway. Los diagramas son
una vista resumida, no un permiso para saltar transiciones. Una orden mantiene
su responsable; una visita determina ocupación y seguimiento.

## Orden

```mermaid
stateDiagram-v2
    [*] --> solicitado: cliente confirma solicitud
    solicitado --> solicitado: técnico acepta reserva futura
    solicitado --> en_camino: atención inmediata o inicio de primera visita
    en_camino --> en_diagnostico: código de encuentro o llegada justificada
    en_diagnostico --> en_reparacion: técnico inicia trabajo autorizado
    en_reparacion --> en_reparacion: entrega, observación o corrección
    en_reparacion --> finalizado: conformidad o cierre justificado
    solicitado --> cancelado: cancelación permitida
    en_camino --> cancelado: resolución permitida con motivo
    en_diagnostico --> cancelado: resultado sin reparación validado
    en_reparacion --> cancelado: resultado sin reparación, sin entrega
```

No todos los cierres se admiten en todas las situaciones. Los diagnósticos y
hechos requeridos se validan en SQL. Después de una entrega no se cancela para
eludir conformidad. `cancelado` puede conservar una visita y un resultado sin reparación.

## Visita y pausa

```mermaid
stateDiagram-v2
    [*] --> propuesta: coordinación propone
    propuesta --> programada: técnico acepta
    propuesta --> cancelada: rechazo o cancelación justificada
    propuesta --> vencida: plazo agotado
    programada --> en_camino: técnico inicia y agenda permite
    programada --> cancelada: coordinación cancela reserva
    en_camino --> en_atencion: encuentro confirmado
    en_camino --> terminada: pausa o resolución
    en_atencion --> terminada: pausa, entrega o resolución
```

Una continuación puede estar `en_camino` con una orden todavía `en_reparacion`.
No se retrocede la etapa global. Una fecha estimada de repuesto no crea reserva.

## Cotización y calidad

```mermaid
flowchart TD
    D[Diagnóstico] --> Q[Cotización enviada]
    Q --> A[Cliente acepta]
    Q --> R[Cliente rechaza o vence]
    A --> T[Trabajo autorizado]
    T --> E[Entrega con evidencia privada]
    E --> C{Revisión del cliente}
    C -->|Conforme| F[Finalizado]
    C -->|Observado| O[Coordinación revisa]
    O -->|Corrección autorizada| V[Continuación compatible]
    V --> N[Nueva entrega versionada]
    N --> C
    O -->|Cierre permitido y justificado| F
```

Ninguna flecha acredita pago, factura o garantía comercial.

## Gestión de continuidad, cuenta o comentario

```mermaid
stateDiagram-v2
    [*] --> pendiente: solicitante envía con clave idempotente
    pendiente --> en_revision: coordinación responde
    pendiente --> resuelta: coordinación registra resolución
    pendiente --> rechazada: coordinación explica rechazo
    en_revision --> en_revision: nueva respuesta con revisión vigente
    en_revision --> resuelta: resolución registrada
    en_revision --> rechazada: rechazo registrado
```

Se conserva cada respuesta. La gestión no reemplaza las acciones operativas:
no reasigna, desactiva, modifica identidad ni reescribe estrellas automáticamente.
Un relevo o reincidencia puede vincular otra orden del mismo cliente después de
resolver la anterior. La nueva solicitud se crea explícitamente, no por un trabajo programado.

## GPS

```mermaid
flowchart LR
    V[Visita en trayecto] --> C[Participante consiente]
    C --> S[Sesión por orden y visita]
    S --> P[Muestras recientes y autorizadas]
    P --> W[Ticket efímero y WebSocket de contraparte]
    S --> X[Pausa, llegada, cierre, revocación o vencimiento]
    X --> B[Cerrar acceso y retirar posiciones]
```

No hay mapa administrativo en vivo. El domicilio de la ficha administrativa
se consulta por una acción explícita y no es el GPS del cliente.

## Secuencia principal

```mermaid
sequenceDiagram
    actor C as Cliente
    participant F as Fixly y PostgreSQL
    actor A as Coordinación
    actor T as Técnico
    C->>F: Solicitud con clave idempotente
    F-->>C: Orden registrada
    A->>F: Propuesta de visita compatible
    T->>F: Aceptar reserva
    F-->>C: Reserva confirmada, sin viaje
    T->>F: Iniciar visita
    T->>F: Consentir GPS y enviar muestras
    C->>F: Consultar seguimiento autorizado
    C->>F: Generar código al encontrarse
    T->>F: Confirmar código
    T->>F: Diagnóstico y cotización
    C->>F: Autorizar trabajo
    T->>F: Reparación y entrega con evidencia
    C->>F: Conformidad u observación
    F-->>C: Estado y siguiente paso
    C->>F: Emitir/descargar informe versionado
    C->>F: Calificación privada confirmada
```

## Glosario

| Término | Significado |
|---|---|
| Orden | Compromiso de servicio con responsable |
| Visita | Ocupación concreta del técnico |
| Atención | Situación operativa, pausas y conformidad |
| Cotización | Propuesta económica de trabajo, no pago |
| Entrega | Declaración de trabajo con evidencia y versión |
| Conformidad | Respuesta del cliente sobre la entrega |
| Gestión | Solicitud y respuesta trazables |
| Reclamo | Disputa formal del servicio, distinta de una consulta |
| Informe | Snapshot operativo descargable, no factura |
