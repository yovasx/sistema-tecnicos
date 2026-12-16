# Mejoras para la demostración y validación funcional

## Alcance

Una empresa prestadora y demostración local. Se conservan las cuentas demo,
PostgreSQL, documentos y GPS de participantes. No se modifican privilegios,
secretos ni despliegue productivo. La validación con personas sigue pendiente.

## Cambios implementados

| Área | Acceso y comportamiento |
|---|---|
| Sesión | Ante caída de red/500 al restaurar, permite reintentar sin borrar credencial ni abrir pantallas protegidas; un 401 revoca el acceso |
| Reportes CSV | Calendario de Bolivia y máximo compartido de 366 días inclusivos |
| Orientación | «Qué sigue» según etapa, visita, pausa y conformidad, sin inventar autorización |
| Notificaciones | Campana/contador, aviso de novedades mientras Fixly está visible, lectura individual o en lote hasta un ID recibido |
| Acceso a servicio | La notificación abre la atención propia; se protege el regreso durante una edición |
| Gestiones | Mi cuenta → Ayuda y gestiones; desde la atención para casos vinculados a orden |
| Coordinación | Gestiones: respuesta con revisión concurrente e historial inmutable de respuestas anteriores |
| Continuidad | Solicitud de relevo, registro de contacto, actualización de repuesto y reincidencia |
| Cuenta | Solicitudes de corrección documental, desactivación, datos personales y ayuda |
| Correo | Cuenta local sin Google → Seguridad → Cambiar mi correo; contraseña actual, código SMTP y cierre de sesiones al confirmar |
| Sesiones | Seguridad → Cerrar todas mis sesiones; revoca JWT y retira GPS asociado sin borrar órdenes |
| Calificaciones | Confirmación previa, distribución, contexto de muestra pequeña y gestiones de revisión de comentario/error |
| Informes | Renderizador separado, estados legibles, BOB, fecha de Bolivia, impresión y contenido persistido por versión |
| Navegación | Las colas documentales y de cobertura se abren desde Técnicos o el dashboard, sin duplicar el sidebar |

## Límites importantes

- Una gestión registra la solicitud y la respuesta. **No ejecuta automáticamente**
  una desactivación, corrección de identidad, cambio de responsable ni modificación
  de estrellas. Coordinación debe efectuar las acciones existentes que correspondan.
- El cambio libre de identidad técnica aprobada permanece bloqueado. La solicitud
  documental permite comunicar y seguir la necesidad; un nuevo procedimiento para
  aplicar correcciones con documentación sustitutiva requiere otra entrega.
- La desactivación se gestiona desde Usuarios, respetando las órdenes abiertas.
- El relevo no sobrescribe el técnico. Se resuelve la atención anterior con sus
  controles existentes y el cliente confirma otra solicitud cuando corresponda.
- Coordinación puede vincular la nueva orden al relevo/reincidencia si pertenece
  al mismo cliente y la anterior está cerrada. No se copian precios ni se crea
  una orden automáticamente.
- Contacto y repuesto guardan detalle declarado con fecha de registro. Se pide
  indicar canal/resultado o responsable/estimación en el texto; no son llamadas
  verificadas, inventario ni reservas de agenda.
- Una reincidencia no concede garantía comercial o reparación gratuita.
- Revisar una valoración no permite reescribirla. Las estrellas y comentario
  original permanecen. No se implementó ocultamiento automático de comentarios.
- No hay listado de dispositivos/sesiones individuales ni revocación individual.
  Sí cierre global real.
- Las cuentas vinculadas a Google no utilizan el cambio local de correo. No se
  fusionan identidades. El administrador mantiene su flujo administrativo.
- El chat no se envía por correo. Mailpit recibe correos de cuenta, no push.
- No hay avisos garantizados con navegador cerrado; no se implementó push nativo
  ni permiso de notificaciones del navegador.
- Los diagramas y guiones no constituyen evidencia de entrevistas o GPS físico.

## Privacidad y limpieza funcional

Se retiran rutas, adaptadores y pantallas de mapa administrativo en vivo,
liquidaciones y moderación general de chat. Se conserva el mapa puntual del
domicilio de la ficha administrativa, abierto por acción explícita, y el GPS
consentido de los participantes. Se retira AMQP/RabbitMQ sin consumidores.
No se borran tablas históricas, migraciones aplicadas ni volúmenes existentes.

## Migraciones y API

V39 añade gestiones, eventos y cierre global. V40 añade cambio de correo local.
V41 alinea el límite de correo con los 150 caracteres de la cuenta.
No se modifican migraciones anteriores.

- `GET/POST /api/gestiones`, listado propio paginado; filtro opcional `orden`.
- `GET /api/admin/gestiones`.
- `POST /api/admin/gestiones/{id}/responder`, con revisión y respuesta.
- `GET /api/notificaciones/resumen`.
- `PATCH /api/notificaciones/leer-hasta`, con `hasta` propio.
- `POST /api/perfil/sesiones/cerrar`.
- `POST /api/perfil/correo/solicitar` y `/confirmar`.
- `/api/perfil/reputacion` incorpora distribución de estrellas.

Las gestiones usan clave UUID y huella de contenido: el mismo envío devuelve
el ID persistido, incluso después de responderse. El límite es 30/día y una
gestión pendiente por tipo, cuenta y orden. Los participantes no eligen el
destinatario de una calificación ni pueden consultar gestiones ajenas.

El correo nuevo se verifica con seis cifras, diez minutos, cinco intentos,
60 segundos entre envíos y cinco solicitudes/día. No se devuelve ni registra
el código en API/logs. El correo anterior se conserva hasta confirmar. Cambiar
correo invalida recuperación pendiente y sesiones; no cambia ID, rol ni aprobaciones.

## Evidencia y documentos académicos

- [Preguntas y respuestas](defensa-preguntas-y-respuestas.txt).
- [Prompt para el agente del informe](prompt-informe-academico.txt).
- [Diagramas y glosario](estados-y-secuencias.md).
- [Guion de validación](validacion/guion-y-criterios.md).
- [Plantilla sin resultados inventados](validacion/registro-sesiones.csv).

## Comprobación

La suite Java prueba gestiones privadas/idempotentes, respuestas concurrentes,
relevo sin reasignación, reincidencia sin reapertura, reporte sin cambio de
estrellas, cierre global, lectura hasta un ID, rutas retiradas, límites de
fechas y cambio de correo con intentos persistentes.

Playwright recorre fallos de restauración, respuesta perdida de gestión,
respuesta de coordinación, protección del borrador, lectura en lote, rangos
de reporte y verificación SMTP usando una cuenta nueva; no cambia correos demo.
Se conserva la suite completa de operación, cuenta, chat, cobertura y GPS emulado.

```powershell
cd mobile
npm run verificar:demo
node node_modules/typescript/bin/tsc --noEmit
npm run verificar:lenguaje
# Solo contra proyecto Docker demo aislado:
$env:FIXLY_E2E_DEMO='1'
$env:FIXLY_E2E_URL='http://localhost:9081'
$env:FIXLY_E2E_MAILPIT_URL='http://localhost:8025'
npm run verificar:web
```

## Actualizar sin borrar datos

```powershell
git switch main
git pull --ff-only origin main
docker compose up -d --build --wait --wait-timeout 300
```

Si hay trabajo local, conservarlo antes de cambiar de rama. No usar `down -v`.
El arranque de un clon nuevo sigue siendo `docker compose up -d`.
