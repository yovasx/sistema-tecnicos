const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

async function clienteNuevo(request) {
  const email = `validacion-${randomUUID()}@ejemplo.bo`;
  const r = await request.post('/api/auth/registro', { data: {
    nombre: 'Cliente', apellido: 'Validación', email, telefono: '70001122',
    password: 'Fixly2026!', tipoCliente: 'persona',
  } });
  expect(r.ok()).toBeTruthy();
  return { ...(await r.json()), email };
}
async function cargarSesion(page, sesion) {
  await page.addInitScript(token => localStorage.setItem('access_token', token), sesion.token);
  await page.goto('/');
}
async function cuenta(page) {
  await page.getByRole('button', { name: 'Abrir Mi cuenta', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar mi información', exact: true })).toBeVisible();
}

test('una caída al restaurar sesión permite reintentar sin borrar la credencial ni mostrar contenido privado', async ({ page, request }) => {
  const sesion = await clienteNuevo(request);
  await page.route('**/api/auth/me', ruta => ruta.fulfill({ status: 503, contentType: 'application/json',
    body: JSON.stringify({ codigo: 'NO_DISPONIBLE', mensaje: 'Servidor no disponible para la prueba.' }) }));
  await cargarSesion(page, sesion);
  await expect(page.getByRole('button', { name: 'Reintentar conexión de sesión', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('access_token'))).toBe(sesion.token);
  await expect(page.getByRole('button', { name: 'Abrir Mi cuenta', exact: true })).toHaveCount(0);
  await page.unroute('**/api/auth/me');
  await page.getByRole('button', { name: 'Reintentar conexión de sesión', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir Mi cuenta', exact: true })).toBeVisible();
});

test('gestión con respuesta perdida se reintenta sin duplicados y coordinación responde dentro de Fixly', async ({ page, request, browser }, info) => {
  const sesion = await clienteNuevo(request);
  await cargarSesion(page, sesion); await cuenta(page);
  await page.getByRole('button', { name: 'Ayuda y gestiones', exact: true }).click();
  await page.getByRole('button', { name: 'Nueva gestión', exact: true }).click();
  const motivo = `Necesito ayuda para organizar una nueva visita de prueba ${randomUUID()}.`;
  await page.getByRole('textbox', { name: 'Motivo y detalle de la gestión', exact: true }).fill(motivo);
  let gestion, envios = 0;
  await page.route('**/api/gestiones', async ruta => {
    if (ruta.request().method() !== 'POST') return ruta.continue();
    envios++;
    if (envios > 1) return ruta.continue();
    const r = await ruta.fetch(); gestion = (await r.json()).id;
    await ruta.abort('failed');
  });
  await page.getByRole('button', { name: 'Enviar gestión a coordinación', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Comprobar mediante el mismo envío', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Motivo y detalle de la gestión', exact: true })).not.toBeEditable();
  await page.getByRole('button', { name: 'Comprobar mediante el mismo envío', exact: true }).click();
  await expect(page.getByText(`Gestión #${gestion} registrada.`, { exact: false })).toBeVisible();
  const headers = { Authorization: `Bearer ${sesion.token}` };
  expect((await (await request.get('/api/gestiones', { headers })).json()).total).toBe(1);
  const contexto = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081' });
  try {
    const admin = await (await request.post('/api/auth/login', { data: { email: 'admin@fixly.bo', password: 'Fixly2026!' } })).json();
    const coordinacion = await contexto.newPage();
    await cargarSesion(coordinacion, admin);
    await coordinacion.getByRole('button', { name: 'Gestiones', exact: true }).click();
    await coordinacion.getByRole('button', { name: `Responder gestión ${gestion}`, exact: true }).click();
    await coordinacion.getByRole('button', { name: 'Resultado de la gestión: Resuelta', exact: true }).click();
    const respuesta = `Revisamos tu solicitud de demostración ${gestion} y explicamos el siguiente paso.`;
    await coordinacion.getByRole('textbox', { name: 'Respuesta de coordinación', exact: true }).fill(respuesta);
    // La protección agregada debe mantener todos los editores, no el último montado.
    await coordinacion.getByRole('button', { name: 'Resumen', exact: true }).click();
    await expect(coordinacion.getByText('Tienes cambios sin guardar', { exact: true })).toBeVisible();
    await coordinacion.getByRole('button', { name: 'Seguir editando', exact: true }).click();
    await coordinacion.getByRole('button', { name: 'Guardar respuesta de gestión', exact: true }).click();
    await expect(coordinacion.getByText('Respuesta registrada y notificada', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Actualizar gestiones', exact: true }).click();
    await expect(page.getByText(`Resuelta: ${respuesta}`, { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('gestion-resuelta.png'), fullPage: true });
    await page.getByRole('button', { name: 'Notificaciones', exact: true }).click();
    await expect(page.getByText(`Coordinación respondió a tu gestión #${gestion}.`, { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Marcar todas como leídas', exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar lectura de todas', exact: true }).click();
    await expect.poll(async () => (await (await request.get('/api/notificaciones/resumen', { headers })).json()).pendientes).toBe(0);
  } finally { await contexto.close(); }
});

test('reportes bloquea 367 días y admite 366 días inclusivos', async ({ page, request }) => {
  const admin = await (await request.post('/api/auth/login', { data: { email: 'admin@fixly.bo', password: 'Fixly2026!' } })).json();
  await cargarSesion(page, admin);
  await page.getByRole('button', { name: 'Reportes', exact: true }).click();
  await page.getByRole('textbox', { name: 'Desde', exact: true }).fill('2024-01-01');
  await page.getByRole('textbox', { name: 'Hasta', exact: true }).fill('2025-01-01');
  await expect(page.getByRole('button', { name: 'Descargar reporte CSV', exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Hasta', exact: true }).fill('2024-12-31');
  await expect(page.getByRole('button', { name: 'Descargar reporte CSV', exact: true })).toBeEnabled();
});

test('cambiar correo verifica por SMTP en Mailpit y conserva la cuenta sin modificar usuarios demo', async ({ page, request }) => {
  const sesion = await clienteNuevo(request), nuevo = `correo-${randomUUID()}@ejemplo.bo`;
  await cargarSesion(page, sesion); await cuenta(page);
  await page.getByRole('button', { name: 'Seguridad', exact: true }).click();
  await page.getByRole('button', { name: 'Cambiar mi correo de acceso', exact: true }).click();
  await page.getByRole('textbox', { name: 'Nuevo correo de acceso', exact: true }).fill(nuevo);
  await page.getByLabel('Contraseña actual para cambiar correo', { exact: true }).fill('Fixly2026!');
  await page.getByRole('button', { name: 'Enviar verificación de nuevo correo', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Código de verificación del nuevo correo', exact: true })).toBeVisible();
  const mailpit = process.env.FIXLY_E2E_MAILPIT_URL || 'http://localhost:8025';
  let codigo;
  await expect.poll(async () => {
    const listado = await (await request.get(`${mailpit}/api/v1/messages`)).json();
    const mensaje = listado.messages.find(m => m.To?.some(d => d.Address === nuevo));
    if (!mensaje) return false;
    const detalle = await (await request.get(`${mailpit}/api/v1/message/${mensaje.ID}`)).json();
    codigo = detalle.Text.match(/código es:\s*(\d{6})/)?.[1];
    return !!codigo;
  }).toBe(true);
  await page.getByRole('textbox', { name: 'Código de verificación del nuevo correo', exact: true }).fill(codigo);
  await page.getByRole('button', { name: 'Confirmar nuevo correo y cerrar sesiones', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ya tengo cuenta', exact: true }).first()).toBeVisible();
  expect((await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${sesion.token}` } })).status()).toBe(401);
  const entrada = await request.post('/api/auth/login', { data: { email: nuevo, password: 'Fixly2026!' } });
  expect(entrada.ok()).toBeTruthy();
  expect((await entrada.json()).usuario.id).toBe(sesion.usuario.id);
});
