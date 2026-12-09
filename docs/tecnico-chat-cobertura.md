# Técnico: cobertura, chat y asignación

## Uso

- **Mi cobertura → Preparar propuesta:** elige el centro tocando el mapa,
  moviendo el pin, confirmando el centro del mapa con el teclado o solicitando
  GPS puntual. Ajusta el radio en metros o con los botones de distancia. «Ver
  toda la cobertura» encuadra las áreas completas. No se escriben coordenadas.
- Las áreas azules son vigentes; el círculo ámbar es una propuesta. Una zona
  histórica rectangular no se transforma automáticamente: la propuesta
  reemplaza todas las zonas solo después de la aprobación administrativa.
  La revisión, las restricciones de disponibilidad y la auditoría se conservan.
  El alta usa el mismo editor visual, con su límite vigente de 20 km; las
  propuestas admiten hasta cinco zonas de 100 m a 50 km.
- **Notificaciones → Mis conversaciones:** abre el chat del servicio.
  Disponible para cliente persona, empresa y técnico. En teléfono, la empresa
  también puede abrir «Mensajes con mis técnicos» desde Inicio, sin añadir
  otra pestaña a la barra inferior. El detalle del servicio muestra el chat
  antes de la operación y del mapa.
- El chat es exclusivamente interno: no envía correos, SMS ni notificaciones
  push. Requiere asignación y autorización como participante; no requiere GPS.
  La administración no tiene acceso a esta bandeja ni a sus mensajes.
- Los recientes se consultan cada tres segundos mientras la vista está
  visible; no es un WebSocket de chat. La bandeja se actualiza cada cinco.
  «Marcar conversación como leída hasta aquí» confirma explícitamente la
  lectura hasta el mensaje mostrado. Los mensajes que llegan después siguen
  pendientes. El emisor solo ve «Leído» tras esa confirmación, no por abrir
  una notificación o por una actualización automática.
- El borrador permanece en memoria y no se pierde al recibir mensajes.
  Si se pierde una respuesta de envío, se conserva texto y clave para
  reintentar sin duplicados; un rechazo confirmado permite corregir el texto.
  El historial tiene páginas de 50 mensajes. Las conversaciones cerradas
  conservan el historial, pero no permiten mensajes nuevos.

## Asignación y seguimiento

El panel explica los impedimentos propios para recibir atenciones: fuera de
servicio, sin especialidad activa, sin cobertura vigente o capacidad ocupada
por visita/reserva próxima. No expone direcciones ni identidades de solicitudes
sin aceptar. Incluye acceso a hasta cinco servicios propios en curso.

Las ofertas visibles se vuelven a filtrar por compatibilidad, intento vigente,
disponibilidad y agenda. V38 impide **generar avisos nuevos** de solicitudes con
categoría desactivada, cliente inactivo/eliminado o reserva pendiente. Conserva
el máximo de 18 destinatarios por intento, tres intentos, el rechazo, la espera
de reconsideración, la aceptación transaccional y el historial de envíos.
No elimina avisos históricos ni reescribe migraciones aplicadas.

Aceptar una atención inmediata inicia la visita en camino, **no el GPS**.
Aceptar una reserva futura asigna responsable sin iniciar el viaje. Desde el
detalle se puede confirmar una reserva o iniciar su trayecto usando las
mismas funciones de agenda y sus restricciones; no es un selector de estados.
El GPS requiere autorización posterior, HTTPS/localhost en web y señal reciente.
El cliente no necesita compartir su GPS para ver al técnico.

La distancia de una oferta se identifica como distancia **al ofrecer**, no
como posición actual ni tiempo de llegada. La ruta vial sigue requiriendo
consentimiento y un proveedor configurado. Nunca se simula movimiento operativo.

## API y conservación de datos

- `GET /api/conversaciones?pagina=0`: páginas de 20 conversaciones propias,
  participante, categoría, estado, pendientes y fecha de actividad; sin
  ubicación, contactos ni extractos de mensajes.
- `GET /api/servicios/{id}/mensajes?antes=0`: incorpora participante y
  `leidoEn`. GET no marca lecturas.
- `PATCH /api/servicios/{id}/mensajes/leer`, cuerpo `{"hasta":123}`:
  exige un mensaje de esa conversación, solo marca mensajes recibidos hasta
  ese ID, nunca los propios ni los futuros. Idempotente.
- Las lecturas usan las columnas existentes `leido_en`/`entregado_en`.
  Respuestas privadas `no-store`. El remitente del POST sigue siendo el JWT,
  no un ID suministrado por la interfaz.
- V38 solo sustituye la función pública de despacho; no altera datos,
  documentos, conversaciones ni zonas existentes.

## Verificación reproducible

Las pruebas Java usan PostgreSQL/PostGIS real. Playwright se ejecuta únicamente
con `FIXLY_E2E_DEMO=1` contra un proyecto Docker **aislado**. Incluye intercambio
cliente/técnico y empresa/técnico, vista móvil técnica, respuesta perdida tras
commit y reintento idempotente, lectura explícita, borrador durante recepción,
edición visual de cobertura y aprobación administrativa. Los recorridos GPS
existentes usan posiciones emuladas con WebSocket real y rótulo demostrativo;
no acreditan GPS físico ni segundo plano.

Para actualizar una instalación, después de publicar y obtener la revisión
correspondiente, hay que reconstruir web y backend con Docker Compose.
`git pull` solo no actualiza contenedores. No usar `down -v` ni borrar volúmenes.

### Resultado local del 9 de diciembre de 2026

- 355 pruebas Java, 44 suites, sin fallos ni omisiones, con PostgreSQL/PostGIS.
- TypeScript y lenguaje neutral aprobados; 15 pruebas de GPS/mapas aprobadas.
- Docker aislado actualizado a V38 conservando su base y documentos.
- 13 recorridos Playwright aprobados. Se omite únicamente el simulador
  interactivo exclusivo de desarrollo, ausente de la imagen de producción.
  Se verifican reservas iniciales y continuaciones desde el detalle: estas
  últimas conservan `en_reparacion` y aun así habilitan el acceso al GPS.
- Pendiente: GPS físico, segundo plano nativo y validación con personas.
