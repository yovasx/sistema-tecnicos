# Instalar o actualizar Fixly en la laptop

## Requisitos

- Docker Desktop iniciado, Compose v2 y virtualización/WSL2 habilitados.
- Git para obtener el repositorio.
- Internet durante la primera construcción (imágenes, Maven, Gradle y npm).
- Puertos libres 9081, 9080, 8025 y 1025. Postgres no publica puerto por defecto.

No se necesita instalar Java, Gradle, Node, npm ni PostgreSQL para usar la web.
Las cuentas y secretos predeterminados son de demostración local, no de producción.

## Primera instalación

Desde PowerShell o terminal:

```powershell
git clone --branch main https://github.com/yovasx/sistema-tecnicos.git
cd sistema-tecnicos
docker compose up -d
```

Ese comando construye las imágenes y levanta la base, la API, la web y Mailpit.
No requiere `.env`, instalación de dependencias ni compilación previa en el host.
La construcción inicial puede tardar varios minutos. Para esperar además a que
todos los servicios estén saludables:

```powershell
docker compose up -d --wait --wait-timeout 300
```

CI comprueba el arranque con `docker compose up -d` desde un checkout limpio,
sin una construcción separada anterior.

- Web: http://localhost:9081
- API y base real: http://localhost:9080/api/ping
- Bandeja de correos demo: http://localhost:8025

```powershell
docker compose ps
docker compose logs --tail 100 backend
```

Si hay puertos ocupados, copia `.env.example` a `.env` y cambia los correspondientes.
No necesitas crear `.env` si los valores predeterminados te sirven.

## Actualizar una copia existente

Primero comprueba que no haya trabajo local pendiente:

```powershell
git status
git switch main
git pull --ff-only origin main
docker compose up -d --build --wait --wait-timeout 300
```

Si Git informa cambios locales o ramas divergentes, no uses reset ni borres archivos:
conserva ese trabajo o clona en otra carpeta limpia.

Flyway aplica las migraciones nuevas conservando la base y los documentos. No copies
JARs ni ejecutes SQL manualmente. **No uses `docker compose down -v` para actualizar.**
`git pull` por sí solo no cambia las imágenes que Docker ya está ejecutando:
el comando con `--build` incorpora el código descargado a la web y al backend.
Conserva el mismo nombre de proyecto/carpeta y `.env` si quieres reutilizar los volúmenes;
otro `-p` utiliza datos independientes.

### Respaldo antes de migrar una base con datos importantes

Con la aplicación detenida para evitar cambios durante el respaldo:

```powershell
docker compose stop web backend
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/fixly-antes.dump'
docker compose cp postgres:/tmp/fixly-antes.dump ./fixly-antes.dump
docker compose cp backend:/app/uploads ./fixly-documentos-antes
docker compose up -d --build --wait --wait-timeout 300
```

Protege esos archivos fuera del repositorio: contienen información privada.
No restaures encima de una base en uso. Los respaldos deben verificarse en una base
separada antes de considerarlos una estrategia de recuperación.

## Acceso de demostración

Contraseña de todas estas cuentas: `Fixly2026!`.

| Perfil | Correo |
|---|---|
| Coordinación | `admin@fixly.bo` |
| Cliente | `maria.quispe@ejemplo.bo` |
| Cliente empresa | `contacto@ferreteria-lapaz.bo` |
| Técnico | `diego.vargas@ejemplo.bo` |

Usa perfiles separados del navegador o ventanas privadas para mostrar varios roles.
Mailpit captura correos de invitación/recuperación, no los entrega a Gmail.

## Preparar la agenda

Para ubicación, ruta y demostración del acercamiento del técnico, consulta
[`mapa-seguimiento.md`](mapa-seguimiento.md). No necesitas escribir coordenadas
en las solicitudes ni direcciones guardadas. El GPS web necesita HTTPS o localhost.

1. Entra como coordinación y abre **Agenda**.
2. Registra el horario laboral del técnico para el día que usarás.
3. Crea una solicitud como cliente.
4. Propón una visita futura compatible, con número de orden, técnico y motivo.
5. Como técnico, consulta ese día y acepta la propuesta.
6. El cliente verá la reserva; todavía no hay trayecto.
7. Dentro del horario permitido, el técnico inicia el trayecto y confirma llegada
   con el código que genera el cliente.

No hay horarios laborales inventados en los seeds. Las atenciones inmediatas
dependen de disponibilidad declarada y espacio libre previsto en la agenda.

## Detener y volver a iniciar

```powershell
docker compose stop
docker compose up -d
```

También puedes usar `docker compose down`; conserva volúmenes. Tras cambiar código,
siempre reconstruye con `--build`.

## Pruebas opcionales

Suite Java dentro de Docker, solo sobre una base demo/de pruebas:

```powershell
docker compose --profile pruebas run --build --rm pruebas
```

Los recorridos de navegador requieren Node únicamente para desarrollar/verificar,
no para usar la aplicación. Se ejecutan sobre un proyecto Docker aislado:

```powershell
cd mobile
npm ci
npx playwright install chromium
$env:FIXLY_E2E_DEMO='1'
$env:FIXLY_E2E_URL='http://localhost:9081'
npm run verificar:web
```

Crean y cierran solicitudes demo. No ejecutarlos con datos reales.

## Límites de la demostración

- Mapas y Google necesitan Internet; no representan un servicio offline.
- El stack está ligado a loopback: abrir un puerto en el firewall por sí solo no
  expone la API al teléfono.
- GPS web en teléfono requiere un origen seguro HTTPS y acceso de red configurado.
- GPS nativo en segundo plano y Google nativo necesitan development build y ensayo
  físico. La validación web no reemplaza ese ensayo.
- Un error de checksum de Flyway no se resuelve borrando datos: conserva el mensaje
  y revisa si una migración aplicada fue modificada.
