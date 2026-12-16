# Validación funcional de Fixly — demostración local

**Estado: preparada, pendiente de ejecución con personas.**
No se registran resultados, entrevistas ni beneficios supuestos.

## Preparación

- Registrar commit, fecha, navegador/dispositivo y puertos utilizados.
- Usar un proyecto Docker demo aislado. No mezclar fixtures con datos reales.
- Probar previamente correo de cuenta en Mailpit, mapas y descarga de informes.
- Preparar tres cuentas: cliente, técnico y coordinación; empresa como cuarto perfil.
- No cambiar disponibilidad, horarios ni consentimientos sin explicarlo.
- Pedir consentimiento para observar y, separadamente, grabar. La persona puede detener la sesión.
- Identificar participantes como P01, P02, etc. No incluir CI, domicilio real ni contraseñas en el informe.

## Consigna inicial

«Queremos evaluar el sistema, no tus habilidades. Intenta resolver cada tarea
como lo harías normalmente. Puedes explicar lo que esperas que ocurra. Si algo
no se entiende, registraremos el problema. No hay respuestas correctas que debas adivinar».

## Tareas sin instrucciones de navegación

| ID | Rol | Consigna | Criterio observable |
|---|---|---|---|
| V01 | Cliente | Corrige tu teléfono y comprueba que quedó guardado | Lo encuentra y lo conserva al recargar |
| V02 | Cliente | Guarda un lugar y solicita atención para un equipo | Identifica orden, lugar y siguiente paso |
| V03 | Coordinación | Organiza una visita futura e intenta un cruce | Interpreta conflicto y reserva válida |
| V04 | Técnico | Confirma la reserva sin comenzar todavía el viaje | Distingue aceptación de inicio |
| V05 | Técnico/cliente | Inicia el trayecto y confirma el encuentro | Comprende GPS consentido y código |
| V06 | Técnico | Registra un diagnóstico y propone el trabajo | Reconoce que falta autorización |
| V07 | Cliente | Revisa y responde la cotización | No confunde autorización con pago |
| V08 | Ambos | Envía un mensaje y encuentra la respuesta | Usa chat interno y lectura explícita |
| V09 | Técnico | Falta un repuesto; informa y organiza la continuación | Distingue pausa, estimación y reserva |
| V10 | Técnico/coordinación | No puedes continuar por enfermedad | Registra relevo; no asume cambio automático |
| V11 | Cliente/coordinación | Hay un problema con el trabajo entregado | Observa, revisa y conserva versiones |
| V12 | Cliente | El trabajo corregido es satisfactorio | Confirma conformidad y reconoce finalización |
| V13 | Ambos | Descarga el documento del servicio | Distingue provisional/final y no factura |
| V14 | Cliente | Valora la atención y revisa tu opinión | Entiende confirmación y privacidad |
| V15 | Técnico | Detectas un comentario que requiere revisión | Registra gestión sin cambiar estrellas |
| V16 | Cliente | La falla reaparece después del cierre | Reporta reincidencia sin asumir garantía |
| V17 | Cliente | Cambia tu correo en una cuenta local de prueba | Verifica por Mailpit y vuelve a ingresar |
| V18 | Cliente | Se interrumpe el servidor al volver a la aplicación | Comprende indisponibilidad y reintento |

No es necesario ejecutar todas las tareas con cada persona. Registrar las
seleccionadas y el motivo. Alternar participantes y tareas para reducir fatiga.

## Registro

Utilizar `registro-sesiones.csv`. Iniciar el tiempo al leer la consigna y
detenerlo al completar o abandonar. Separar espera técnica y tiempo de uso.
Si se interviene, registrar qué ayuda se dio: no contar esa tarea como éxito sin ayuda.
El observador no debe orientar antes de registrar la dificultad.

Al terminar preguntar:

1. ¿Qué esperabas que ocurriera?
2. ¿Cómo supiste qué hacer después?
3. ¿Qué información faltó o sobró?
4. ¿Qué texto resultó confuso?
5. ¿En qué difiere del procedimiento que utilizas hoy?

## Análisis y repetición

- Éxito sin ayuda: tareas completadas sin ayuda / tareas intentadas.
- Mostrar también cantidades y composición de la muestra, no solo porcentajes.
- Reportar errores, abandonos y ayuda; no excluir tareas fallidas.
- Clasificar: bloqueante, importante o menor.
- Vincular cada hallazgo a una corrección o a una justificación de no cambio.
- Repetir las tareas afectadas y conservar ambas rondas.
- No atribuir causalidad ni reducción de costos sin un diseño de comparación.

## Ensayo separado de GPS físico

Registrar equipo, sistema, navegador/build, permisos, precisión y conectividad.
Usar dos participantes y ubicación realmente obtenida del dispositivo:
activación consentida, movimiento, pérdida de señal, pausa, llegada y cierre.
Comprobar que la contraparte deja de ver posiciones al terminar el trayecto.
No publicar coordenadas reales en las evidencias académicas.

Las posiciones emuladas de Playwright prueban integración, no hardware.
Una app web oculta no debe prometer seguimiento en segundo plano.
