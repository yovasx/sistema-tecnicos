# Datos y respaldo de la demostración local

Los accesos y el recorrido manual están en [cuentas-y-guion-demo.txt](cuentas-y-guion-demo.txt).

## Carga identificada

V43 amplía el catálogo a diez categorías y agrega diez cuentas ficticias, únicamente
si no existen sus correos/NIT. No modifica identidades ni coberturas anteriores.
Las cuentas nuevas se registran en `admin_svc.cuentas_demo`.

V44 carga 60 snapshots ficticios en esas cuentas (45 cierres sin falla y 15
cancelaciones), con `es_demo=true`, descripción explícita y tiempos sintéticos.
No reconstruye una cadena histórica de acciones humanas ni emite informes,
cotizaciones, pagos o evidencias. No hay visitas activas ni posiciones GPS.
La carga es de una sola vez, con fechas relativas a su aplicación; no es un
generador diario. Los gráficos incluyen el conteo demo y las exportaciones
identifican los registros ficticios.

## Reportes

CSV detallado y PDF agregado por categoría, estado y origen demo/registrado.
Ambos usan días inclusivos de Bolivia y máximo 366 días. El resumen PDF no
reemplaza los informes HTML versionados de cada servicio ni es una factura.

## Copia de base de datos

`POST /api/admin/respaldos` exige sesión administrativa activa y contraseña actual
local. Ejecuta `pg_dump` sin shell, con parámetros de conexión del servidor;
la contraseña de PostgreSQL no viaja por argumentos ni se devuelve al navegador.
El cliente PostgreSQL se instala en la imagen runtime. El servicio no necesita
Docker socket, montajes del host ni privilegios adicionales de PostgreSQL.

La copia lógica consistente usa formato custom, sin propietarios ni ACL.
Se descarga como adjunto privado `no-store`; el archivo temporal se elimina
tras la generación. Solo admite una generación simultánea por proceso,
una solicitud por actor/minuto, 90 segundos y un resultado de hasta 64 MB.
La auditoría guarda actor, fecha, resultado y tamaño; nunca contraseñas ni copia.
`generado` significa archivo generado, no prueba de que el usuario lo guardó.

**Contiene información privada y hashes de cuenta.** No es un archivo público
ni debe adjuntarse al repositorio. No incluye roles globales, documentos,
avatares, secretos de configuración ni el volumen `documentos_data`.
El respaldo completo requiere conservar también esos archivos y la configuración.
No hay endpoint de restauración ni cambio de privilegios de la base.

Antes de depender de una copia:

1. Comprueba el índice con `pg_restore --list archivo.dump`.
2. Restaura exclusivamente en otra base aislada con PostGIS compatible.
3. Verifica datos, versión Flyway y referencias a los archivos privados.
4. Conserva una copia protegida del volumen de documentos.

El proyecto sigue siendo una demo local, no una instalación de producción.
Las pruebas emuladas no acreditan GPS físico ni validación con personas.
