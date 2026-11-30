const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const correos = { admin: 'admin@fixly.bo', cliente: 'maria.quispe@ejemplo.bo', tecnico: 'diego.vargas@ejemplo.bo' };

async function acceso(request, rol) {
  const r = await request.post('/api/auth/login', { data: { email: correos[rol], password: 'Fixly2026!' } });
  expect(r.ok()).toBeTruthy();
  const datos = await r.json();
  return { Authorization: `Bearer ${datos.token}` };
}
async function entrar(page, rol) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ya tengo cuenta', exact: true }).first().click();
  await page.getByRole('textbox', { name: 'Correo electrónico', exact: true }).fill(correos[rol]);
  await page.getByLabel('Contraseña', { exact: true }).fill('Fixly2026!');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page.getByText(correos[rol], { exact: true })).toBeVisible();
}
async function crearOrden(request, headers) {
  const cat = await (await request.get('/api/ordenes/categorias', { headers })).json();
  const r = await request.post('/api/ordenes', { headers, multipart: {
    clave: randomUUID(), categoria: String(cat.find(c => c.nombre === 'Plomería').id),
    descripcion: 'Prueba E2E aislada: fuga de agua que requiere una visita.',
    latitud: '-16.50', longitud: '-68.135', referencia: 'Sopocachi, referencia de pruebas E2E.', urgencia: 'false',
  } });
  expect(r.status()).toBe(201);
  return (await r.json()).id;
}
async function cerrar(request, headers, orden) {
  const a = await (await request.get(`/api/servicios/${orden}/atencion`, { headers })).json();
  if (!['finalizado', 'cancelado'].includes(a.estado)) {
    const r = await request.post(`/api/admin/agenda/${orden}/cierre`, { headers, data: {
      revision: a.revision, accion: 'cancelacion_previa', motivo: 'Fin de fixture E2E del proyecto aislado.',
    } });
    expect(r.ok()).toBeTruthy();
  }
}

test('administración recorre las secciones y reportes sin errores de render', async ({ page }) => {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await entrar(page, 'admin');
  for (const titulo of ['Coordinación', 'Agenda', 'Órdenes', 'Usuarios', 'Técnicos', 'Catálogo', 'Reportes', 'Resumen']) {
    await page.getByRole('button', { name: titulo, exact: true }).click();
    await expect(page.getByText(titulo, { exact: true }).first()).toBeVisible();
  }
  await page.getByRole('button', { name: 'Agenda', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Proponer visita', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Billetera', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Moderar chat', exact: true })).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('cliente abre su servicio y descarga un informe provisional privado', async ({ page, request }) => {
  const cliente = await acceso(request, 'cliente');
  const admin = await acceso(request, 'admin');
  const orden = await crearOrden(request, cliente);
  try {
    await entrar(page, 'cliente');
    await page.getByRole('button', { name: 'Servicios', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`^Orden ${orden},`) }).click();
    await page.getByRole('button', { name: 'Emitir informe provisional', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Descargar informe 1 · Provisional', exact: true })).toBeVisible();
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar informe 1 · Provisional', exact: true }).click();
    expect((await descarga).suggestedFilename()).toMatch(/\.html$/);
    const otro = await request.post('/api/auth/login', { data: { email: 'jorge.mamani@ejemplo.bo', password: 'Fixly2026!' } });
    const token = (await otro.json()).token;
    expect((await request.get(`/api/servicios/${orden}/gestion`, { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(404);
  } finally { await cerrar(request, admin, orden); }
});

test('técnico confirma una propuesta sin iniciar el trayecto y cliente ve la reserva', async ({ page, request, browser }) => {
  const admin = await acceso(request, 'admin');
  const cliente = await acceso(request, 'cliente');
  const tecnico = await acceso(request, 'tecnico');
  const orden = await crearOrden(request, cliente);
  try {
    const me = await (await request.get('/api/auth/me', { headers: tecnico })).json();
    const manana = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const dia = new Date(`${manana}T12:00:00-04:00`).getUTCDay() || 7;
    expect((await request.put('/api/admin/agenda/horario', { headers: admin, data: { tecnico: me.id, dia, desde: '08:00', hasta: '18:00' } })).ok()).toBeTruthy();
    const a = await (await request.get(`/api/servicios/${orden}/atencion`, { headers: admin })).json();
    const propuesta = await request.post(`/api/admin/agenda/${orden}/proponer`, { headers: admin, data: {
      tecnico: me.id, revision: a.revision, inicio: `${manana}T10:00:00-04:00`, fin: `${manana}T11:00:00-04:00`,
      motivo: 'Visita programada para verificar el circuito E2E.',
    } });
    expect(propuesta.ok(), await propuesta.text()).toBeTruthy();
    const visita = (await propuesta.json()).id;
    await entrar(page, 'tecnico');
    await page.getByRole('button', { name: 'Agenda', exact: true }).click();
    await page.getByLabel('Desde', { exact: true }).fill(manana);
    await page.getByLabel('Hasta', { exact: true }).fill(manana);
    await page.getByRole('button', { name: 'Consultar agenda', exact: true }).click();
    await page.getByRole('button', { name: `Aceptar visita #${visita}`, exact: true }).click();
    await page.getByRole('textbox', { name: 'Motivo de la acción', exact: true }).fill('Confirmo el compromiso horario de esta visita.');
    await page.getByRole('button', { name: 'Confirmar acción de agenda', exact: true }).click();
    await expect(page.getByRole('button', { name: `Iniciar trayecto #${visita}`, exact: true })).toBeVisible();
    const detalle = await (await request.get(`/api/ordenes/${orden}`, { headers: cliente })).json();
    expect(detalle.estado).toBe('solicitado');
    expect(detalle.enTrayecto).toBe(false);
    const contexto = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081' });
    const pc = await contexto.newPage();
    await entrar(pc, 'cliente');
    await pc.getByRole('button', { name: 'Agenda', exact: true }).click();
    await pc.getByLabel('Desde', { exact: true }).fill(manana);
    await pc.getByLabel('Hasta', { exact: true }).fill(manana);
    await pc.getByRole('button', { name: 'Consultar agenda', exact: true }).click();
    await expect(pc.getByText(`Visita #${visita} · Orden #${orden} · Plomería`, { exact: true })).toBeVisible();
    await contexto.close();
  } finally { await cerrar(request, admin, orden); }
});

test('coordinación autoriza corrección y cliente confirma la segunda entrega', async ({ page, request, browser }) => {
  const admin = await acceso(request, 'admin');
  const cliente = await acceso(request, 'cliente');
  const tecnico = await acceso(request, 'tecnico');
  const orden = await crearOrden(request, cliente);
  const post = async (ruta, headers, data) => {
    const r = await request.post(ruta, { headers, data });
    expect(r.ok(), `${ruta}: ${await r.text()}`).toBeTruthy();
    return r;
  };
  await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } });
  await post(`/api/tecnicos/servicios/${orden}/aceptar`, tecnico, {});
  const codigo = await (await post(`/api/servicios/${orden}/atencion/codigo`, cliente, {})).json();
  await post(`/api/servicios/${orden}/atencion/llegada`, tecnico, { codigo: codigo.codigo });
  const q = await (await post(`/api/tecnicos/servicios/${orden}/cotizaciones`, tecnico, {
    clave: randomUUID(), motivo: 'Diagnóstico de fijación y reparación autorizada.',
    items: [{ tipo: 'mano_obra', descripcion: 'Ajuste y comprobación de fijación', cantidad: 1, precioUnitario: 100 }],
  })).json();
  await post(`/api/ordenes/${orden}/cotizaciones/${q.id}/responder`, cliente, { acepta: true });
  await post(`/api/tecnicos/servicios/${orden}/reparacion`, tecnico, {});
  async function atencion() { return (await request.get(`/api/servicios/${orden}/atencion`, { headers: admin })).json(); }
  async function entregar(trabajo) {
    const a = await atencion();
    const r = await request.post(`/api/servicios/${orden}/atencion/entrega`, { headers: tecnico, multipart: {
      revision: String(a.revision), trabajo,
      evidencia: { name: 'comprobacion.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nPrueba privada E2E\n%%EOF') },
    } });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  await entregar('Se ajustó la fijación y se realizaron comprobaciones de funcionamiento.');
  await post(`/api/servicios/${orden}/atencion/conformidad`, cliente, {
    revision: (await atencion()).revision, conforme: false, comentario: 'Persistió una vibración al poner el equipo en marcha.',
  });
  await entrar(page, 'admin');
  await page.getByRole('button', { name: 'Coordinación', exact: true }).click();
  await page.getByRole('textbox', { name: 'Consultar otra orden por ID', exact: true }).fill(String(orden));
  await page.getByRole('button', { name: 'Abrir atención por ID', exact: true }).click();
  await page.getByRole('button', { name: 'Autorizar corrección del trabajo', exact: true }).click();
  await page.getByRole('textbox', { name: 'Motivo de coordinación', exact: true }).fill('Revisar nuevamente la fijación sin costo adicional.');
  await page.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
  await expect(page.getByText('Corrección autorizada.', { exact: false }).first()).toBeVisible();
  await post(`/api/servicios/${orden}/atencion/incidencia`, tecnico, {
    revision: (await atencion()).revision, accion: 'reanudar', motivo: 'Continúo en el lugar para corregir la fijación autorizada.',
  });
  await entregar('Se corrigió definitivamente la fijación y se comprobó la ausencia de vibraciones.');
  const contexto = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081' });
  const pc = await contexto.newPage();
  try {
    await entrar(pc, 'cliente');
    await pc.getByRole('button', { name: 'Servicios', exact: true }).click();
    await pc.getByRole('button', { name: new RegExp(`^Orden ${orden},`) }).click();
    await expect(pc.getByText('Entrega versión 1 · observado', { exact: true })).toBeVisible();
    await expect(pc.getByText('Entrega versión 2 · pendiente', { exact: true })).toBeVisible();
    await pc.getByRole('button', { name: 'Confirmar conformidad', exact: true }).click();
    await pc.getByRole('textbox', { name: 'Motivo / comentario', exact: true }).fill('Ahora funciona sin vibraciones y estoy conforme.');
    await pc.getByRole('button', { name: 'Confirmar acción', exact: true }).click();
    await expect(pc.getByText('Cliente conforme', { exact: true })).toBeVisible();
    await pc.getByRole('button', { name: 'Emitir informe final', exact: true }).click();
    await expect(pc.getByRole('button', { name: 'Descargar informe 1 · Final', exact: true })).toBeVisible();
  } finally { await contexto.close(); }
});
