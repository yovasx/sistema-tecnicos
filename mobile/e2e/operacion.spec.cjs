const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
test.use({ video: 'on' });
const correos = { admin: 'admin@fixly.bo', cliente: 'maria.quispe@ejemplo.bo',
  empresa: 'contacto@ferreteria-lapaz.bo', tecnico: 'diego.vargas@ejemplo.bo' };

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
  if ((page.viewportSize()?.width ?? 1360) >= 1024)
    await expect(page.getByText(correos[rol], { exact: true })).toBeVisible();
  else await expect(page.getByRole('tablist')).toBeVisible();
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
      revision: a.revision, accion: ['solicitado', 'en_camino'].includes(a.estado) ? 'cancelacion_previa' : 'otro_sin_reparacion',
      motivo: 'Fin de fixture E2E del proyecto aislado.',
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

test('cliente marca su dirección con GPS sin campos de coordenadas', async ({ page, context, request }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -16.5, longitude: -68.135, accuracy: 10 });
  const cliente = await acceso(request, 'cliente');
  const anterior = await (await request.get('/api/perfil/preferencias', { headers: cliente })).json();
  // Ejercitar el consentimiento integrado si la preferencia estaba desactivada.
  expect((await request.put('/api/perfil/preferencias', { headers: cliente,
    data: { ...anterior, permitirGps: false } })).ok()).toBeTruthy();
  try {
    await entrar(page, 'cliente');
    await page.getByRole('button', { name: 'Servicios', exact: true }).click();
    await page.getByRole('button', { name: 'Nueva solicitud', exact: true }).click();
    await page.getByRole('radio', { name: /Plomería/ }).click();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.getByRole('textbox', { name: 'Descripción del problema', exact: true }).fill('Fuga de agua en el grifo de la cocina.');
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Latitud', exact: true })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Longitud', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Usar mi ubicación', exact: true }).click();
    await page.getByRole('button', { name: 'Permitir GPS puntual y ubicarme', exact: true }).click();
    await expect(page.getByText('Lugar marcado.', { exact: false })).toBeVisible();
    await page.getByRole('textbox', { name: 'Dirección o referencia', exact: true }).fill('Entrada principal de prueba, puerta azul.');
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByText('Punto confirmado en el mapa', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar la solicitud', exact: true }).click();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir Mi cuenta', exact: true }).click();
    await page.getByRole('button', { name: 'Direcciones', exact: true }).click();
    await page.getByRole('button', { name: 'Agregar dirección', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Latitud', exact: true })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Longitud', exact: true })).toHaveCount(0);
    await expect(page.getByRole('application', { name: 'Mapa del servicio', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  } finally {
    const actual = await (await request.get('/api/perfil/preferencias', { headers: cliente })).json();
    await request.put('/api/perfil/preferencias', { headers: cliente, data: { ...actual, permitirGps: anterior.permitirGps } });
  }
});

test.describe('demostración GPS con dispositivos emulados y WebSocket real', () => {
  test('cliente ve al técnico acercarse y el técnico recibe la ubicación opcional del cliente', async ({ page, context, request, browser }, info) => {
    test.setTimeout(120000);
    const cliente = await acceso(request, 'cliente'), tecnico = await acceso(request, 'tecnico'), admin = await acceso(request, 'admin');
    const orden = await crearOrden(request, cliente);
    const ct = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081',
      viewport: { width: 1360, height: 950 }, permissions: ['geolocation'],
      geolocation: { latitude: -16.496, longitude: -68.139, accuracy: 10 },
      recordVideo: { dir: info.outputPath('tecnico-video') } });
    const pt = await ct.newPage();
    const mensajesCliente = [], mensajesTecnico = [];
    const recibir = lista => ws => { if (ws.url().endsWith('/api/ws/seguimiento')) ws.on('framereceived', f => {
      try { lista.push(JSON.parse(String(f.payload))); } catch {}
    }); };
    page.on('websocket', recibir(mensajesCliente));
    pt.on('websocket', recibir(mensajesTecnico));
    const muestras = [];
    pt.on('response', r => { if (r.url().endsWith('/api/tecnicos/ubicacion')) muestras.push(r.status()); });
    try {
      expect((await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } })).ok()).toBeTruthy();
      const aceptar = await request.post(`/api/tecnicos/servicios/${orden}/aceptar`, { headers: tecnico, data: {} });
      expect(aceptar.ok(), await aceptar.text()).toBeTruthy();
      await entrar(pt, 'tecnico');
      await rotularDemo(pt);
      await pt.getByRole('button', { name: 'Servicios', exact: true }).click();
      await pt.getByRole('button', { name: `Abrir servicio ${orden}`, exact: true }).click();
      await expect(pt.getByText('Tu recorrido hacia el cliente', { exact: true })).toBeVisible();
      expect(muestras).toEqual([]);
      await pt.getByRole('button', { name: 'Activar GPS mientras la app esté visible', exact: true }).click();
      await pt.getByRole('button', { name: 'Confirmar y solicitar permiso GPS', exact: true }).click();
      await expect.poll(() => muestras.includes(204)).toBe(true);
      await entrar(page, 'cliente');
      await rotularDemo(page);
      await page.getByRole('button', { name: 'Servicios', exact: true }).click();
      await page.getByRole('button', { name: new RegExp(`^Orden ${orden},`) }).click();
      await expect(page.getByText('GPS reciente', { exact: true })).toBeVisible();
      await expect.poll(() => mensajesCliente.some(d => d.posicion?.latitud === -16.496 && d.vigente)).toBe(true);
      // Proveedor vial controlado: el CI no depende de un servidor público ni envía ubicaciones a terceros.
      let rutas = 0;
      await page.route(`**/api/ordenes/${orden}/seguimiento/ruta`, async ruta => {
        rutas++;
        await ruta.fulfill({ json: { puntos: [{ latitud: -16.496, longitud: -68.139 }, { latitud: -16.5, longitud: -68.135 }],
          distanciaMetros: 900, duracionSegundos: 150 } });
      });
      expect(rutas).toBe(0);
      await page.getByRole('button', { name: 'Autorizar y mostrar ruta por calles', exact: true }).click();
      await expect(page.getByText('Ruta orientativa:', { exact: false })).toBeVisible();
      expect(rutas).toBe(1);
      await ct.setGeolocation({ latitude: -16.498, longitude: -68.137, accuracy: 10 });
      await expect.poll(() => mensajesCliente.some(d => d.posicion?.latitud === -16.498 && d.vigente), { timeout: 20000 }).toBe(true);
      await ct.setGeolocation({ latitude: -16.4995, longitude: -68.1355, accuracy: 10 });
      await expect.poll(() => mensajesCliente.some(d => d.posicion?.latitud === -16.4995 && d.vigente), { timeout: 20000 }).toBe(true);
      const quietoDesde = Date.now();
      // Chromium conserva la fecha de su override hasta recibir otra muestra.
      // Emular lecturas NUEVAS en el MISMO lugar, sin alterar fechas en la aplicación.
      const lecturasQuieto = setInterval(() => void ct.setGeolocation({
        latitude: -16.4995, longitude: -68.1355, accuracy: 10,
      }).catch(() => {}), 10000);
      try {
        await expect.poll(() => mensajesCliente.some(d => d.posicion?.latitud === -16.4995
          && Date.parse(d.posicion.actualizadoEn) > quietoDesde + 30000 && d.vigente), { timeout: 45000 }).toBe(true);
      } finally { clearInterval(lecturasQuieto); }
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: -16.5002, longitude: -68.1351, accuracy: 10 });
      await page.getByRole('button', { name: 'Compartir mi ubicación con el técnico', exact: true }).click();
      await page.getByRole('button', { name: 'Confirmar y solicitar permiso GPS', exact: true }).click();
      await expect.poll(() => mensajesTecnico.some(d => d.posicionCliente?.latitud === -16.5002 && d.clienteVigente),
        { timeout: 20000 }).toBe(true);
      await page.screenshot({ path: info.outputPath('cliente-seguimiento.png'), fullPage: true });
      await pt.screenshot({ path: info.outputPath('tecnico-seguimiento.png'), fullPage: true });
      await pt.getByRole('button', { name: 'Detener GPS del servicio', exact: true }).click();
      await expect(page.getByText('Esperando GPS del técnico', { exact: true })).toBeVisible();
      await expect(page.getByText('Ruta orientativa:', { exact: false })).toHaveCount(0);
      await expect(pt.getByText('El cliente comparte su ubicación actual (círculo azul).', { exact: true })).toBeVisible();
      const ajeno = await acceso(request, 'admin');
      expect((await request.post(`/api/ordenes/${orden}/seguimiento/ruta`, { headers: ajeno,
        data: { consentimiento: true } })).status()).toBe(403);
    } finally { await ct.close(); await cerrar(request, admin, orden); }
  });
});

async function rotularDemo(page) {
  await page.evaluate(() => {
    const aviso = document.createElement('div');
    aviso.textContent = 'DEMOSTRACIÓN · GPS Y RUTA EMULADOS · WEBSOCKET REAL';
    Object.assign(aviso.style, { position: 'fixed', top: '0', left: '0', right: '0',
      zIndex: '999999', padding: '8px', background: '#7a4800', color: '#fff',
      textAlign: 'center', font: 'bold 13px sans-serif', pointerEvents: 'none' });
    document.body.appendChild(aviso);
  });
}

test('demostración interactiva de desarrollo no usa GPS ni modifica órdenes', async ({ page }, info) => {
  test.skip(process.env.FIXLY_E2E_DESARROLLO !== '1', 'El simulador solo existe en __DEV__.');
  test.setTimeout(120000);
  await entrar(page, 'cliente');
  const escrituras = [];
  page.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/api/')) escrituras.push(r.url()); });
  await page.getByRole('button', { name: 'Servicios', exact: true }).click();
  await page.getByRole('button', { name: 'Ver demostración del recorrido', exact: true }).click();
  await expect(page.getByText('DEMOSTRACIÓN · SIN GPS REAL', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar demostración', exact: true }).click();
  await expect(page.getByText('Acercamiento de ejemplo: 0%', { exact: true })).not.toBeVisible();
  await page.getByRole('button', { name: 'Pausar demostración', exact: true }).click();
  await expect(page.getByRole('application', { name: 'Mapa del servicio', exact: true })).toHaveCount(2);
  await page.screenshot({ path: info.outputPath('demo-interactiva.png'), fullPage: true });
  await page.getByRole('button', { name: 'Reiniciar demostración', exact: true }).click();
  await expect(page.getByText('Acercamiento de ejemplo: 0%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar demostración', exact: true }).click();
  expect(escrituras).toEqual([]);
});

test('empresa también ve al técnico por WebSocket en su orden', async ({ page, request }) => {
  const empresa = await acceso(request, 'empresa'), tecnico = await acceso(request, 'tecnico'), admin = await acceso(request, 'admin');
  const orden = await crearOrden(request, empresa);
  const mensajes = [];
  page.on('websocket', ws => { if (ws.url().endsWith('/api/ws/seguimiento')) ws.on('framereceived', f => {
    try { mensajes.push(JSON.parse(String(f.payload))); } catch {}
  }); });
  try {
    expect((await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } })).ok()).toBeTruthy();
    expect((await request.post(`/api/tecnicos/servicios/${orden}/aceptar`, { headers: tecnico, data: {} })).ok()).toBeTruthy();
    const inicio = await request.post(`/api/tecnicos/servicios/${orden}/gps`, { headers: tecnico,
      data: { plataforma: 'web', segundoPlano: false } });
    expect(inicio.ok()).toBeTruthy();
    const { sesion } = await inicio.json();
    expect((await request.post('/api/tecnicos/ubicacion', { headers: tecnico, data: {
      sesion, latitud: -16.499, longitud: -68.136, precision: 10, capturadoEn: new Date().toISOString(),
    } })).ok()).toBeTruthy();
    await entrar(page, 'empresa');
    await rotularDemo(page);
    await page.getByRole('button', { name: 'Órdenes', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`^Orden ${orden},`) }).click();
    await expect(page.getByText('GPS reciente', { exact: true })).toBeVisible();
    await expect.poll(() => mensajes.some(d => d.orden === orden && d.posicion?.latitud === -16.499)).toBe(true);
  } finally { await cerrar(request, admin, orden); }
});

test('solicitud adaptable permite confirmar el centro con teclado sin GPS', async ({ page }, info) => {
  await entrar(page, 'cliente');
  await page.getByRole('button', { name: 'Servicios', exact: true }).click();
  await page.getByRole('button', { name: 'Nueva solicitud', exact: true }).click();
  await page.getByRole('radio', { name: /Plomería/ }).click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('textbox', { name: 'Descripción del problema', exact: true }).fill('Problema de grifería para prueba de accesibilidad.');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  const mapa = page.getByRole('application', { name: 'Mapa del servicio', exact: true });
  await mapa.focus();
  await mapa.press('ArrowUp');
  await page.getByRole('button', { name: 'Usar el centro del mapa', exact: true }).click();
  await expect(page.getByText('Lugar marcado.', { exact: false })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('textbox', { name: 'Dirección o referencia', exact: true }).fill('Entrada principal, referencia de prueba accesible.');
  const limites = await mapa.boundingBox();
  expect(limites.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('solicitud-movil.png'), fullPage: true });
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByText('Punto confirmado en el mapa', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar la solicitud', exact: true }).click();
  await page.getByRole('button', { name: 'Descartar', exact: true }).click();
});

for (const rol of ['cliente', 'empresa']) {
  test(`chat interno ${rol} y técnico intercambian mensajes sin GPS y reintentan sin duplicados`, async ({ page, request, browser }, info) => {
    const cliente = await acceso(request, rol), tecnico = await acceso(request, 'tecnico'), admin = await acceso(request, 'admin');
    const orden = await crearOrden(request, cliente);
    const ct = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081',
      viewport: { width: 390, height: 844 } });
    const pt = await ct.newPage();
    const texto = `Consulta privada del servicio ${orden}: ¿puedes confirmar la entrada?`;
    const respuesta = `Sí, usaré la entrada principal del servicio ${orden}.`;
    const intentos = [];
    try {
      expect((await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } })).ok()).toBeTruthy();
      expect((await request.post(`/api/tecnicos/servicios/${orden}/aceptar`, { headers: tecnico, data: {} })).ok()).toBeTruthy();
      if (rol === 'empresa') await page.setViewportSize({ width: 390, height: 844 });
      await entrar(page, rol);
      await page.getByRole('button', { name: rol === 'empresa' ? 'Mensajes con mis técnicos' : 'Notificaciones', exact: true }).click();
      await page.getByRole('button', { name: `Abrir chat del servicio ${orden}`, exact: true }).click();
      await expect(page.getByText('Diego Vargas', { exact: true }).first()).toBeVisible();
      // El servidor recibe el primer mensaje, pero se pierde su respuesta al navegador.
      await page.route(`**/api/servicios/${orden}/mensajes`, async ruta => {
        if (ruta.request().method() !== 'POST') return ruta.continue();
        intentos.push(ruta.request().postDataJSON());
        const r = await ruta.fetch();
        if (intentos.length === 1) await ruta.abort('failed');
        else await ruta.fulfill({ response: r });
      });
      await page.getByRole('textbox', { name: 'Mensaje', exact: true }).fill(texto);
      await page.getByRole('button', { name: 'Enviar mensaje', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Mensaje', exact: true })).not.toBeEditable();
      await page.getByRole('button', { name: 'Reintentar mensaje', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Mensaje', exact: true })).toHaveValue('');
      expect(intentos).toHaveLength(2);
      expect(intentos[0]).toEqual(intentos[1]);
      const guardados = await (await request.get(`/api/servicios/${orden}/mensajes`, { headers: cliente })).json();
      expect(guardados.mensajes.filter(m => m.contenido === texto)).toHaveLength(1);

      await entrar(pt, 'tecnico');
      await pt.getByRole('tab', { name: /Notif/ }).click();
      await expect(pt.getByText('1 sin leer', { exact: true }).first()).toBeVisible();
      await pt.getByRole('button', { name: `Abrir chat del servicio ${orden}`, exact: true }).click();
      await expect(pt.getByText(texto, { exact: true })).toBeVisible();
      await pt.getByRole('button', { name: 'Marcar conversación como leída hasta aquí', exact: true }).click();
      await expect(page.getByText(/· Leído$/, { exact: false })).toBeVisible();
      await pt.getByRole('textbox', { name: 'Mensaje', exact: true }).fill(respuesta);
      await pt.getByRole('button', { name: 'Enviar mensaje', exact: true }).click();
      // Sin pulsar Actualizar: el receptor conserva su borrador mientras llegan mensajes.
      await page.getByRole('textbox', { name: 'Mensaje', exact: true }).fill('Gracias, estaré en la puerta.');
      await expect(page.getByText(respuesta, { exact: true })).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Mensaje', exact: true })).toHaveValue('Gracias, estaré en la puerta.');
      await page.getByRole('button', { name: 'Descartar borrador del mensaje', exact: true }).click();
      await page.getByRole('button', { name: 'Confirmar descarte del mensaje', exact: true }).click();
      await page.screenshot({ path: info.outputPath(`chat-${rol}.png`), fullPage: true });
      await pt.screenshot({ path: info.outputPath('chat-tecnico-movil.png'), fullPage: true });
      expect((await request.get(`/api/ordenes/${orden}/seguimiento`, { headers: cliente })).ok()).toBeTruthy();
    } finally { await ct.close(); await cerrar(request, admin, orden); }
  });
}

test('técnico edita cobertura con pin y radio sin coordenadas, y administración aprueba el reemplazo', async ({ page, context, request, browser }, info) => {
  const tecnico = await acceso(request, 'tecnico'), admin = await acceso(request, 'admin');
  expect((await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: false } })).ok()).toBeTruthy();
  const previa = await (await request.get('/api/tecnicos/cobertura', { headers: tecnico })).json();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -16.5, longitude: -68.135, accuracy: 10 });
  let propuesta;
  const ca = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081' });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await entrar(page, 'tecnico');
    await page.getByRole('tab', { name: /Cobertura/ }).click();
    await page.getByRole('button', { name: 'Preparar propuesta de cobertura', exact: true }).click();
    await expect(page.getByRole('textbox', { name: /Latitud|Longitud/ })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'Nombre de zona 1', exact: true }).fill('Cobertura visual E2E');
    await page.getByRole('button', { name: 'Usar mi ubicación como centro', exact: true }).click();
    const mapa = page.getByRole('application', { name: 'Mapa del servicio', exact: true });
    await expect(page.getByText('Centro seleccionado.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: '1 km', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Radio de cobertura en metros (100–50000)', exact: true })).toHaveValue('1000');
    const antes = await mapa.locator('path[stroke="#b36b00"]').last().getAttribute('d');
    await page.getByRole('button', { name: '3 km', exact: true }).click();
    await expect.poll(() => mapa.locator('path[stroke="#b36b00"]').last().getAttribute('d')).not.toBe(antes);
    await mapa.focus();
    await mapa.press('ArrowUp');
    await page.getByRole('button', { name: 'Usar el centro del mapa', exact: true }).click();
    await page.getByRole('textbox', { name: 'Motivo de la nueva cobertura', exact: true }).fill('Defino una zona circular con el mapa para atender solicitudes.');
    expect((await mapa.boundingBox()).width).toBeLessThanOrEqual(390);
    await mapa.scrollIntoViewIfNeeded();
    if (process.env.FIXLY_E2E_MAPA_REAL === '1')
      await expect(mapa.locator('.leaflet-tile-loaded').first()).toBeVisible();
    await page.screenshot({ path: info.outputPath('cobertura-editor-movil.png'), fullPage: true });
    await page.getByRole('button', { name: 'Revisar propuesta antes de enviar', exact: true }).click();
    const enviada = page.waitForResponse(r => r.url().endsWith('/api/tecnicos/cobertura/propuestas') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Confirmar y enviar propuesta', exact: true }).click();
    const r = await enviada; expect(r.ok()).toBeTruthy(); propuesta = (await r.json()).id;
    const pendiente = await (await request.get('/api/tecnicos/cobertura', { headers: tecnico })).json();
    expect(pendiente.zonas).toEqual(previa.zonas);
    const pa = await ca.newPage();
    await entrar(pa, 'admin');
    await pa.getByRole('button', { name: 'Técnicos', exact: true }).click();
    await pa.getByRole('button', { name: 'Revisar propuestas de cobertura', exact: true }).click();
    await pa.getByRole('button', { name: `Revisar propuesta ${propuesta}`, exact: true }).click();
    await pa.getByRole('textbox', { name: 'Motivo de la decisión de cobertura', exact: true }).fill('Centro y radio revisados en el entorno aislado.');
    await pa.getByRole('button', { name: 'Aprobar cobertura propuesta', exact: true }).click();
    await pa.getByRole('button', { name: 'Confirmar decisión de cobertura', exact: true }).click();
    await expect(pa.getByText(`Propuesta #${propuesta} · Aprobada`, { exact: true })).toBeVisible();
    const aprobada = await (await request.get('/api/tecnicos/cobertura', { headers: tecnico })).json();
    expect(aprobada.zonas).toHaveLength(1);
    expect(aprobada.zonas[0].radioMetros).toBe(3000);
    expect(aprobada.revision).toBe(previa.revision + 1);
    expect(aprobada.zonas[0].geometria.coordinates[0].length).toBeGreaterThan(5);
  } finally {
    await ca.close();
    if (propuesta) {
      const actual = await (await request.get('/api/tecnicos/cobertura', { headers: tecnico })).json();
      if (actual.solicitudes.some(s => s.id === propuesta && s.estado === 'pendiente'))
        await request.post(`/api/tecnicos/cobertura/propuestas/${propuesta}/retirar`, { headers: tecnico, data: {} });
    }
    await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } });
  }
});

for (const tipo of ['inicial', 'continuacion']) test(`técnico inicia una reserva ${tipo} desde el detalle y habilita GPS sin activarlo automáticamente`, async ({ page, request }) => {
  const tecnico = await acceso(request, 'tecnico'), cliente = await acceso(request, 'cliente'), admin = await acceso(request, 'admin');
  const orden = await crearOrden(request, cliente);
  try {
    expect((await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } })).ok()).toBeTruthy();
    if (tipo === 'continuacion') {
      const post = async (ruta, headers, data) => {
        const r = await request.post(ruta, { headers, data });
        expect(r.ok(), `${ruta}: ${await r.text()}`).toBeTruthy(); return r;
      };
      await post(`/api/tecnicos/servicios/${orden}/aceptar`, tecnico, {});
      const { codigo } = await (await post(`/api/servicios/${orden}/atencion/codigo`, cliente, {})).json();
      await post(`/api/servicios/${orden}/atencion/llegada`, tecnico, { codigo });
      const { id: cotizacion } = await (await post(`/api/tecnicos/servicios/${orden}/cotizaciones`, tecnico, {
        clave: randomUUID(), motivo: 'Reparación autorizada que necesita una continuación.',
        items: [{ tipo: 'mano_obra', descripcion: 'Reparación de la instalación', cantidad: 1, precioUnitario: 100 }],
      })).json();
      await post(`/api/ordenes/${orden}/cotizaciones/${cotizacion}/responder`, cliente, { acepta: true });
      await post(`/api/tecnicos/servicios/${orden}/reparacion`, tecnico, {});
      const a = await (await request.get(`/api/servicios/${orden}/atencion`, { headers: tecnico })).json();
      await post(`/api/servicios/${orden}/atencion/incidencia`, tecnico, {
        revision: a.revision, accion: 'pausar', motivo: 'Pausa de prueba antes de la visita de continuación.',
        fecha: new Date(Date.now() + 3600000).toISOString(), causa: 'coordinacion',
      });
    }
    const me = await (await request.get('/api/auth/me', { headers: tecnico })).json();
    let inicio = new Date(Date.now() + 5 * 60000), fin = new Date(Date.now() + 25 * 60000);
    const diaBolivia = d => new Date(d.getTime() - 4 * 3600000).toISOString().slice(0, 10);
    if (diaBolivia(inicio) !== diaBolivia(fin)) {
      inicio = new Date(`${diaBolivia(fin)}T00:00:00-04:00`); fin = new Date(inicio.getTime() + 20 * 60000);
    }
    const dia = new Date(`${diaBolivia(inicio)}T12:00:00-04:00`).getUTCDay() || 7;
    expect((await request.put('/api/admin/agenda/horario', { headers: admin,
      data: { tecnico: me.id, dia, desde: '00:00', hasta: '23:59' } })).ok()).toBeTruthy();
    const atencion = await (await request.get(`/api/servicios/${orden}/atencion`, { headers: admin })).json();
    const propuesta = await request.post(`/api/admin/agenda/${orden}/proponer`, { headers: admin, data: {
      tecnico: me.id, revision: atencion.revision, inicio: inicio.toISOString(), fin: fin.toISOString(),
      motivo: 'Visita de prueba próxima para iniciar desde el detalle.',
    } });
    expect(propuesta.ok(), await propuesta.text()).toBeTruthy();
    const visita = (await propuesta.json()).id;
    expect((await request.post(`/api/agenda/visitas/${visita}`, { headers: tecnico, data: {
      revision: 0, accion: 'aceptar', motivo: 'Confirmo la reserva de prueba sin iniciar viaje.',
    } })).ok()).toBeTruthy();
    await entrar(page, 'tecnico');
    await page.getByRole('button', { name: new RegExp(`^Abrir servicio ${orden} ·`) }).click();
    await expect(page.getByRole('button', { name: 'Activar GPS mientras la app esté visible', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: `Iniciar trayecto de visita ${visita}`, exact: true }).click();
    await page.getByRole('textbox', { name: 'Motivo de la acción de visita', exact: true }).fill('Inicio mi trayecto dentro del horario permitido.');
    await page.getByRole('button', { name: 'Confirmar acción de visita', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Activar GPS mientras la app esté visible', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Detener GPS del servicio', exact: true })).toHaveCount(0);
    const snapshot = await (await request.get(`/api/ordenes/${orden}/seguimiento`, { headers: cliente })).json();
    expect(snapshot.vigente).toBe(false);
    expect(snapshot.posicion).toBeNull();
    const detalle = await (await request.get(`/api/tecnicos/servicios/${orden}`, { headers: tecnico })).json();
    expect(detalle.enTrayecto).toBe(true);
    expect(detalle.estado).toBe(tipo === 'continuacion' ? 'en_reparacion' : 'en_camino');
  } finally { await cerrar(request, admin, orden); }
});
