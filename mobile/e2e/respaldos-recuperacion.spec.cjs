const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

test('recuperación completa por Mailpit cambia contraseña y revoca la sesión anterior', async ({ page, request }) => {
  const email = `recuperacion-${randomUUID()}@demo.fixly.invalid`;
  const alta = await request.post('/api/auth/registro', { data: {
    nombre: 'Recuperación', apellido: 'Prueba', email, password: 'Fixly2026!', tipoCliente: 'persona',
  } });
  expect(alta.ok()).toBeTruthy();
  const original = await alta.json();
  await page.goto('/');
  await page.getByRole('button', { name: 'Ya tengo cuenta', exact: true }).first().click();
  await page.getByRole('button', { name: '¿Olvidaste tu contraseña?', exact: true }).click();
  await page.getByRole('textbox', { name: 'Correo electrónico', exact: true }).fill(email);
  await page.getByRole('button', { name: 'Enviar código', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Código de 6 dígitos', exact: true })).toBeVisible();
  const mailpit = process.env.FIXLY_E2E_MAILPIT_URL || 'http://localhost:8025';
  let codigo;
  await expect.poll(async () => {
    const lista = await (await request.get(`${mailpit}/api/v1/messages`)).json();
    const mensaje = lista.messages.find(m => m.To?.some(d => d.Address === email));
    if (!mensaje) return false;
    const detalle = await (await request.get(`${mailpit}/api/v1/message/${mensaje.ID}`)).json();
    codigo = detalle.Text.match(/Fixly es:\s*(\d{6})/)?.[1];
    return !!codigo;
  }).toBe(true);
  await page.getByRole('textbox', { name: 'Código de 6 dígitos', exact: true }).fill(codigo);
  await page.getByRole('button', { name: 'Verificar código', exact: true }).click();
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('NuevaDemo2026!');
  await page.getByLabel('Repite la contraseña', { exact: true }).fill('NuevaDemo2026!');
  await page.getByRole('button', { name: 'Guardar contraseña', exact: true }).click();
  await expect(page.getByText('Contraseña actualizada', { exact: true })).toBeVisible();
  expect((await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${original.token}` } })).status()).toBe(401);
  expect((await request.post('/api/auth/login', { data: { email, password: 'Fixly2026!' } })).status()).toBe(401);
  expect((await request.post('/api/auth/login', { data: { email, password: 'NuevaDemo2026!' } })).ok()).toBeTruthy();
});

test('administración descarga PDF y respaldo privado con confirmación', async ({ page, request }, info) => {
  test.setTimeout(150000);
  const entrada = await request.post('/api/auth/login', { data: { email: 'admin@fixly.bo', password: 'Fixly2026!' } });
  const admin = await entrada.json();
  await page.addInitScript(token => localStorage.setItem('access_token', token), admin.token);
  await page.goto('/');
  await page.getByRole('button', { name: 'Reportes', exact: true }).click();
  const pdfEsperado = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar resumen PDF', exact: true }).click();
  const pdf = await pdfEsperado;
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  await pdf.saveAs(info.outputPath('resumen.pdf'));
  await page.getByLabel('Contraseña administrativa actual', { exact: true }).fill('incorrecta');
  await page.getByRole('button', { name: 'Confirmar y descargar respaldo', exact: true }).click();
  await expect(page.getByText('La contraseña actual no es correcta.', { exact: true })).toBeVisible();
  await page.getByLabel('Contraseña administrativa actual', { exact: true }).fill('Fixly2026!');
  const copiaEsperada = page.waitForEvent('download', { timeout: 110000 });
  await page.getByRole('button', { name: 'Confirmar y descargar respaldo', exact: true }).click();
  const copia = await copiaEsperada;
  expect(copia.suggestedFilename()).toMatch(/\.dump$/);
  const archivo = info.outputPath('base.dump');
  await copia.saveAs(archivo);
  const bytes = require('node:fs').readFileSync(archivo);
  expect(bytes.subarray(0, 5).toString()).toBe('PGDMP');
  await expect(page.getByLabel('Contraseña administrativa actual', { exact: true })).toHaveValue('');
  const limite = await request.post('/api/admin/respaldos', {
    headers: { Authorization: `Bearer ${admin.token}` }, data: { passwordAdmin: 'Fixly2026!' },
  });
  expect(limite.status()).toBe(429);
});
