# Ubicación y seguimiento de visitas

## Solicitar atención sin escribir coordenadas

Cliente persona y empresa usan el mismo selector en Solicitudes y Direcciones:

1. Elige una dirección guardada, **Usar mi ubicación** o toca el mapa.
2. Ajusta el pin en la entrada del lugar de atención.
3. Escribe calle, número o referencia y confirma.

También puedes desplazar el mapa (flechas del teclado en web) y tocar **Usar el
centro del mapa**, sin arrastrar el pin. Los botones admiten dos líneas para no
recortar acciones largas en pantallas pequeñas.

Si el GPS puntual está desactivado, la pantalla permite autorizarlo explícitamente
sin buscar un ajuste en otra sección. No se cambia la preferencia sin confirmar.
Denegar el permiso no bloquea elegir un lugar en el mapa. El GPS puntual no
activa una sesión de seguimiento ni continúa siguiendo el dispositivo.

## Técnico → cliente o empresa

- Al aceptar un trabajo inmediato, se abre su detalle y el mapa del trayecto.
- Una reserva futura no habilita GPS: primero se debe iniciar la visita.
- El técnico autoriza **Activar GPS mientras la app esté visible** y confirma el
  permiso del dispositivo. Solo existe un emisor por cuenta.
- El técnico se ve en verde; el pin azul representa el lugar confirmado del servicio.
- El cliente abre su servicio y ve automáticamente el mapa mientras hay trayecto.
  No necesita compartir su propio GPS para ver al técnico.
- Los reportes GPS se envían como máximo cada 5 segundos. Se obtienen nuevas
  lecturas cada 10 segundos aunque el dispositivo esté quieto; nunca se altera
  la fecha de una muestra vieja.
- La lectura web fuerza `maximumAge: 0`, evitando la caché infinita predeterminada
  de Expo web. Si el sensor devuelve una captura vieja, se descarta; no se inventa
  una señal actual. La animación visual solo interpola dos muestras recibidas.
- El WebSocket publica snapshots autorizados cada 3 segundos. Hay reconexión
  progresiva y consulta puntual manual.
- Cliente/empresa pueden compartir su ubicación móvil opcionalmente con el técnico.
  No cambia el destino registrado, no guarda historial del cliente y se detiene al
  salir/ocultar la pantalla. El técnico también distingue esa posición del destino.
- Sin señal reciente (30 segundos), se retiran el marcador y la ruta. Se retiran
  también al desconectar, detener el GPS, pausar la visita o confirmar la llegada.
  Llegar físicamente cerca no confirma la llegada operativa: se necesita el código.

La vista permite **Centrar recorrido** sin impedir desplazar o ampliar el mapa.
La distancia al lugar se calcula en línea recta con la última muestra válida:
no es la longitud de una ruta vial. La ruta muestra la fecha del último cálculo,
no una hora de llegada garantizada. Su geometría caduca a los 90 s y deja de
mostrarse si el técnico se aleja más de 300 m del origen de ese cálculo.
El detalle se actualiza mientras está visible sin reemplazar formularios en edición.
La ubicación no se publica en un directorio ni en el mapa administrativo.

## Ruta por calles

**Autorizar y mostrar ruta por calles** consulta un proveedor OSRM compatible desde
el backend; no se envían credenciales ni coordenadas en URLs del navegador.
La autorización informa que origen y destino se comparten con el proveedor.
Los mosaicos del mapa también provienen del proveedor configurado.

`POST /api/ordenes/{id}/seguimiento/ruta`, cuerpo
`{"consentimiento":true}`:

- Solo cliente dueño y técnico asignado, cuentas activas.
- Exige visita en trayecto y GPS reciente del técnico; no acepta coordenadas arbitrarias.
- Usa la ubicación confirmada de la atención, incluso si el cliente comparte GPS móvil.
- Revalida permisos, versión/expiración del JWT y visita después de recibir la respuesta externa.
- Responde `no-store`, sin guardar geometrías ni ubicaciones adicionales en la base.
- Límite de una consulta por cuenta cada 30 segundos por instancia; memoria limitada,
  sin coordenadas. El frontend espera al menos 35 s entre consultas; recalcula con
  movimiento de 40 m, al caducar (90 s) o con el botón **Recalcular ruta**.
- Timeout, respuesta acotada y validación de GeoJSON; si falla, el GPS continúa y
  no se reemplaza por una línea recta presentada como ruta vial.
- También valida snapshots y rutas al recibirlos en la app. Una respuesta HTTP
  tardía no sobrescribe una actualización posterior del WebSocket.

`RUTAS_OSRM_URL` configura el servidor, por defecto `https://router.project-osrm.org`
**solo para demostración local**. Dejarla vacía desactiva rutas sin desactivar GPS.
En producción se necesita un servidor propio/contratado, revisar sus condiciones
y evitar logs de las URLs externas (contienen coordenadas). No es un servicio de
tráfico ni navegación giro a giro y no garantiza una hora de llegada.

## Demostraciones

### Interactiva local (solo desarrollo)

En **Servicios** del cliente/empresa o **Panel** del técnico:
**Ver demostración del recorrido → Iniciar demostración**.
Se muestran las vistas del cliente y del técnico sincronizadas, con pausa y reinicio.
Está marcada **DEMOSTRACIÓN · SIN GPS REAL**, usa coordenadas sintéticas en memoria,
no crea órdenes, no pide permisos ni envía muestras. El recorrido punteado es
ilustrativo, no una ruta vial. No se muestra en la web de producción (`__DEV__`).

Para usarla, inicia Expo en desarrollo con la API demo configurada y el origen
permitido en `CORS_ALLOWED_ORIGINS`. No se necesita GPS para esta demostración.

### Dos navegadores y WebSocket real (QA aislado)

```powershell
cd mobile
$env:FIXLY_E2E_DEMO='1'
$env:FIXLY_E2E_URL='http://localhost:9781' # ajustar al proyecto Docker de QA
npm run verificar:web
```

El recorrido automatizado emula GPS con Playwright, autoriza la captura técnica,
mueve al técnico hacia el destino, comprueba que el cliente recibe las nuevas
posiciones por el WebSocket real y que el técnico ve el GPS opcional del cliente.
Comprueba también que detener GPS retira marcador/ruta. La ruta vial se sustituye
por una respuesta controlada solo en el test, sin depender del proveedor público.
Guarda videos `.webm` y capturas en `mobile/test-results/`. Son datos demo,
no evidencia de un ensayo físico ni de tráfico/ruteo real.

`npm run verificar:mapa` comprueba geometría de demo, contrato del mapa y lecturas
de GPS en primer plano. La suite Java verifica autorización/consentimiento, vigencia,
límites, cierre durante cálculo y adaptación OSRM sin Internet.

## Límites de dispositivos

Verificación local: 347 pruebas Java en 44 suites, TypeScript, lenguaje neutral,
7 pruebas GPS y 8 pruebas de mapas. Pasaron 8 recorridos web de producción,
incluidos la elección del lugar con teclado y la vista adaptable;
la demostración interactiva se probó por separado en desarrollo. Una consulta
real de OSRM con puntos sintéticos en La Paz devolvió geometría vial válida.

La revisión de criterios de ingeniería, accesibilidad y defensa está en
[`revision-mapa-calidad.md`](revision-mapa-calidad.md).

Web: GPS solo en HTTPS o localhost; se detiene al ocultar la pestaña. En una laptop
puede ser una ubicación aproximada por red. Nativo: GPS de segundo plano requiere
development build, configuración y permiso adicional, con límites del sistema
operativo. La prueba con navegadores emulados no reemplaza ensayos en teléfonos.
No se cambia el despacho por una subasta/marketplace: el matching conserva cobertura,
especialidad, disponibilidad y capacidad de la empresa.
