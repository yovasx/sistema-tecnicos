# Mi cuenta y calificaciones privadas

## Funciones disponibles

Cliente persona, empresa y técnico comparten **Mi cuenta**, con acceso visible
a edición y calificaciones desde el encabezado, además de estos apartados:

- **Resumen de cuenta:** servicios finalizados, pendientes de calificar,
  valoraciones enviadas y promedio recibido, solo con datos del servidor.
  Si no hay valoraciones, no se inventa una puntuación.
- **Mis datos:** nombre, apellido, teléfono y foto opcional. La empresa también
  puede editar el contacto, razón social y NIT. El teléfono del técnico aprobado
  es editable, pero su identidad documental no se desbloquea.
- **Seguridad:** contraseña local, vinculación Google donde corresponda y
  preferencia GPS puntual del cliente. Cambiar contraseña sigue cerrando todas
  las sesiones; una cuenta solo Google no adquiere contraseña local.
- **Direcciones:** libreta de hasta diez lugares del cliente persona, con
  edición, baja y predeterminada. No modifica órdenes anteriores. La empresa
  conserva sus sucursales en Equipos y sucursales; no se confunden ambos modelos.
- **Calificaciones:** pendientes, recibidas y emitidas, con paginación real.
  La cuenta empresa también tiene acceso. Permite calificar sin buscar primero
  entre todo el historial de órdenes.
- **Perfil profesional**, solo técnico: consulta de aprobación y especialidades,
  sin un CRUD que altere documentos o cobertura aprobados.

Correo de acceso, rol y tipo de cuenta permanecen protegidos. La administración
conserva su perfil administrativo con motivo y auditoría; no puede usar el
perfil genérico para evitar ese flujo. No se agregó borrado físico de usuarios,
pagos, facturas ni reseñas públicas.

### Evolución de la demostración

El correo sigue fuera del formulario genérico, pero una cuenta local sin Google
puede cambiarlo desde Seguridad: contraseña actual, verificación SMTP del nuevo
correo y cierre global al confirmar. Las cuentas vinculadas a Google no usan
este cambio. Se añaden Ayuda y gestiones y cierre global de sesiones.
Las calificaciones incorporan distribución, confirmación previa y solicitud
de revisión sin reescribir estrellas. Ver [detalle vigente](demo-validacion-funcional.md).

## Edición y errores

La edición reutiliza `PUT /api/perfil` y la revisión compartida con administración.
Un conflicto conserva el borrador y bloquea otro guardado hasta cancelar y
actualizar. Guardar actualiza la identidad de sesión desde `/api/auth/me`, no
desde un ID enviado por el formulario.

Los accesos internos de Mi cuenta se deshabilitan mientras hay una edición,
una valoración pendiente o una operación secundaria en curso. Las protecciones
de salida y recarga existentes permanecen activas. Los borradores no se guardan
en localStorage ni se envían al servidor antes de confirmar.

## Cuándo se puede calificar

Debe existir una orden **finalizada**, con cliente y técnico asignados, y el
actor todavía no debe haber emitido su valoración. La entrega por sí sola
mantiene la orden en reparación hasta la conformidad del cliente o el cierre
justificado correspondiente. Cancelar no habilita calificaciones.

La puntuación es de 1 a 5 estrellas y admite un comentario opcional de hasta
1000 caracteres. Hay una valoración por orden y calificador, sin edición
posterior. La base calcula la contraparte; la interfaz nunca envía el usuario
destinatario. Se conserva `reputation.calificar` y sus restricciones.

Si se pierde la respuesta de envío, el formulario conserva y bloquea el
borrador. **Comprobar si se guardó mi valoración** consulta el registro propio:
si existe, muestra la puntuación persistida; si no existe y la orden lo permite,
habilita un nuevo intento. Nunca cambia una valoración ya guardada ni crea una
segunda para ocultar un error de conexión.

Los comentarios son privados. Un técnico recibe la valoración del cliente y
el cliente recibe la valoración del técnico, también si es empresa. Las
identidades eliminadas se enmascaran sin borrar la historia.

## API

- `GET /api/perfil/reputacion`: conserva el contrato previo y añade conteos
  `pendientes` y `emitidas`.
- `GET /api/perfil/calificaciones?tipo=pendientes|recibidas|emitidas&pagina=0`:
  páginas de 20 registros propios, con orden, categoría, contraparte,
  puntuación/comentario si existen y fecha real. No expone ubicación, correo,
  teléfono ni datos de otra cuenta por parámetros.
- `GET /api/perfil/calificaciones/orden/{id}`: estado de la valoración del
  actor en su propia orden; sirve para resolver un envío incierto. Devuelve
  404 a un tercero.
- Los POST de calificación existentes se conservan. Las nuevas consultas
  exigen cliente/técnico, JWT activo y `Cache-Control: no-store`.

No hay migración nueva: las consultas usan el esquema y los datos existentes.
No se modificaron migraciones aplicadas, contraseñas demo ni documentos.

## Verificación

Las pruebas Java cubren separación de pendientes/recibidas/emitidas, empresa,
anonimato, permisos, paginación, identidad eliminada y ausencia de datos de
ubicación/contacto. La suite de perfil conserva validaciones de concurrencia,
auditoría, contraseña e identidad técnica.

`mobile/e2e/cuenta.spec.cjs` usa exclusivamente un proyecto Docker demo aislado
con `FIXLY_E2E_DEMO=1`. Recorre edición y recarga de los tres perfiles, conflicto
de revisión sin perder el borrador y calificaciones bidireccionales tras
aceptación, llegada, cotización, reparación, evidencia y conformidad reales.
Incluye una respuesta de calificación perdida después del commit, recuperada
por consulta sin un segundo POST.

La interfaz web se revisa en escritorio y ancho móvil. Esto no acredita
pruebas físicas en Android/iOS, lectores de pantalla ni validación con usuarios.

Resultado local: 362 pruebas Java en 44 suites, TypeScript, lenguaje neutral,
15 pruebas GPS/mapas y 19 recorridos Playwright aprobados. El simulador exclusivo
de desarrollo queda omitido en la imagen de producción.

## Actualización

Desde la carpeta de la instalación, con las mejoras ya publicadas:

```powershell
git switch main
git pull --ff-only origin main
docker compose up -d --build --wait --wait-timeout 300
```

No usar `down -v`. Git actualiza el código, no las imágenes que ya están
ejecutándose: es necesario reconstruir web y backend.
