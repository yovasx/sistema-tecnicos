# Revisión técnica, UX y defensa del seguimiento

Esta revisión corresponde al mapa de solicitudes, direcciones y seguimiento de
visitas. **No es una certificación de seguridad, aprobación de un jurado real ni
validación con usuarios.** El protocolo con personas continúa pendiente.

## Criterios de aceptación y evidencia

| Criterio | Decisión de diseño | Evidencia automatizada |
|---|---|---|
| Pedir servicio sin conocer coordenadas | GPS puntual, dirección guardada, tocar/mover pin o confirmar centro del mapa | Recorridos Playwright de solicitud con GPS y de selección con teclado |
| Funcionar sin permiso GPS | Elegir/confirmar el lugar en el mapa; sin activar seguimiento | Recorrido de teclado sin permiso; formularios conservan validación del punto |
| Evitar barreras visuales | Botones admiten dos líneas, mapa de 300 px en vista móvil de seguimiento, leyenda textual además de colores | TypeScript, recorrido adaptable a 390 px y capturas |
| No confundir asignación con viaje | Se usa `enTrayecto` del servidor, no solo el estado global de la orden | Prueba de reserva sin iniciar trayecto y suite de agenda |
| Mostrar acercamiento verificable | GPS real autorizado → API → PostgreSQL → snapshot WebSocket → mapa | Dos navegadores con GPS emulado y WebSocket real; recorrido de empresa |
| No aparentar señal | Vigencia 30 s, captura original, precisión validada y ocultación al desconectar | Tests GPS/mapas; detener GPS en el recorrido web |
| No mezclar lecturas viejas con nuevas | Una consulta HTTP tardía no reemplaza un snapshot posterior ni revive una vista oculta | Test de hooks con promesas controladas |
| Privacidad por participante y visita | Dueño/técnico asignado, consentimiento, JWT/versiones y visita revalidados después del cálculo | `RutasControllerTest`, pruebas de seguimiento y WebSocket |
| No dibujar respuestas inválidas | Validación de snapshots/GeoJSON, tamaño, números y extremos próximos al origen/destino | `ProveedorRutasTest` y tests de contrato de mapas |
| No presentar una promesa de llegada | Distancia geodésica actual separada de la ruta y su cálculo sin tráfico; fecha visible | Contratos, cálculo geodésico y UI compartida |
| No gastar consultas indefinidamente | Una consulta por cuenta cada 30 s por instancia; UI espera 35 s, movimiento y caducidad | Prueba de límite y recálculo con controles deshabilitados durante espera |
| Distinguir demo de operación | Simulador solo `__DEV__`, rotulado y sin escrituras; video QA con rótulo de GPS/ruta emulados | Demo interactiva sin POST/DELETE; grabación de dos navegadores |

## Lo que se puede defender

1. La empresa asigna personal según especialidad, cobertura, disponibilidad y
   capacidad. No se ofrece un marketplace ni se promete una optimización de rutas.
2. La orden conserva al responsable; una visita determina la ocupación y el GPS.
   Aceptar una reserva no equivale a comenzar un desplazamiento.
3. La posición móvil opcional del cliente no sustituye el lugar contratado para
   atender el servicio. Se distinguen ambas ubicaciones en el mapa.
4. El mapa no confirma la llegada por proximidad: el encuentro conserva su código
   y su trazabilidad operacional.
5. La distancia actual es geodésica, no distancia vial. La geometría vial procede
   de OSRM, no de unir dos puntos y llamarlo ruta.
6. El tiempo de conducción del proveedor no incluye tráfico, condiciones reales
   del viaje ni demoras operativas. No es una garantía de llegada ni un SLA.
7. Al no tener una señal válida, se muestra esa limitación en lugar de animar
   posiciones inventadas. La interpolación solo suaviza muestras ya recibidas.

## Límites y trabajo pendiente

- Pruebas físicas en Android/iOS, consumo de batería, permisos revocados y GPS
  en segundo plano. La web necesita HTTPS o localhost y deja de emitir al ocultarse.
- Ensayo con clientes, técnicos y coordinación; lectores de pantalla reales y
  comprensión de los mensajes. No afirmar conformidad WCAG ni usabilidad validada.
- OSRM público y mosaicos son servicios externos sin garantía para producción.
  Configurar proveedor propio/contratado y revisar privacidad/licencias.
- El límite de rutas es por instancia. Un despliegue multinodo público requiere
  coordinación del límite en infraestructura; no se afirma protección distribuida.
- Sin tráfico en vivo, navegación giro a giro, push real ni despacho tipo subasta.

## Entrega y actualización

No se reescriben migraciones ni se agregan cambios al esquema en esta entrega.
Se comprueba el arranque Docker y los recorridos sobre una base aislada; las
actualizaciones conservan base y documentos. `git pull` descarga código, pero las
imágenes Docker ya creadas necesitan `docker compose up -d --build`.
No usar `down -v`, resetear Git ni borrar volúmenes para actualizar.
