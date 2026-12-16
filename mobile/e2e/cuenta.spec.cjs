const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
test.use({ video: 'on' });
const erroresDePagina = new WeakMap();
test.beforeEach(({ page }) => {
  const errores = []; erroresDePagina.set(page, errores);
  page.on('pageerror', e => errores.push(e.message));
});
test.afterEach(({ page }) => { expect(erroresDePagina.get(page)).toEqual([]); });
const correos = { cliente: 'maria.quispe@ejemplo.bo', empresa: 'contacto@ferreteria-lapaz.bo',
  tecnico: 'diego.vargas@ejemplo.bo', admin: 'admin@fixly.bo' };

async function acceso(request, rol) {
  const r = await request.post('/api/auth/login', { data: { email: correos[rol], password: 'Fixly2026!' } });
  expect(r.ok()).toBeTruthy();
  return { Authorization: `Bearer ${(await r.json()).token}` };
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
async function abrirCuenta(page) {
  if ((page.viewportSize()?.width ?? 1360) >= 1024)
    await page.getByRole('button', { name: 'Abrir Mi cuenta', exact: true }).click();
  else await page.getByRole('tab', { name: /Perfil|Cuenta/ }).click();
  await expect(page.getByRole('button', { name: 'Editar mi información', exact: true })).toBeVisible();
}
async function restaurarPerfil(request, headers, previo) {
  const actual = await (await request.get('/api/perfil', { headers })).json();
  const r = await request.put('/api/perfil', { headers, data: { revision: actual.revision,
    nombre: previo.nombre, apellido: previo.apellido, telefono: previo.telefono || '',
    razonSocial: previo.razonSocial || '', nit: previo.nit || '' } });
  expect(r.ok(), await r.text()).toBeTruthy();
}

for (const rol of ['cliente', 'empresa', 'tecnico']) {
  test(`mi cuenta ${rol} edita datos permitidos y conserva cambios tras recargar`, async ({ page, request }, info) => {
    const headers = await acceso(request, rol);
    const previo = await (await request.get('/api/perfil', { headers })).json();
    try {
      if (rol === 'empresa') await page.setViewportSize({ width: 390, height: 844 });
      await entrar(page, rol);
      await abrirCuenta(page);
      await expect(page.getByText('Tu actividad en Fixly', { exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath(`cuenta-${rol}-resumen.png`), fullPage: true });
      await page.getByRole('button', { name: 'Editar mi información', exact: true }).click();
      if (rol === 'tecnico') {
        await expect(page.getByRole('textbox', { name: 'Nombre', exact: true })).not.toBeEditable();
        await expect(page.getByRole('textbox', { name: 'Apellido', exact: true })).not.toBeEditable();
      } else {
        await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Contacto de prueba');
        if (rol === 'empresa') await page.getByRole('textbox', { name: 'Razón social', exact: true }).fill('Empresa de pruebas QA');
      }
      await page.getByRole('textbox', { name: 'Teléfono', exact: true }).fill('77776666');
      await expect(page.getByRole('button', { name: 'Seguridad', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
      await expect(page.getByText('Tu información se guardó correctamente.', { exact: true })).toBeVisible();
      const guardado = await (await request.get('/api/perfil', { headers })).json();
      expect(guardado.telefono).toBe('77776666');
      expect(guardado.email).toBe(previo.email);
      expect(guardado.rol).toBe(previo.rol);
      expect(guardado.tipoCliente).toBe(previo.tipoCliente);
      if (rol === 'tecnico') {
        expect(guardado.nombre).toBe(previo.nombre);
        expect(guardado.estadoValidacion).toBe(previo.estadoValidacion);
        expect(guardado.especialidades).toEqual(previo.especialidades);
      }
      await page.reload();
      await abrirCuenta(page);
      await expect(page.getByText('77776666', { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: 'Seguridad', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Cambiar contraseña', exact: true })).toBeVisible();
    } finally { await restaurarPerfil(request, headers, previo); }
  });
}

test('una edición concurrente conserva el borrador y exige actualizar antes de guardar', async ({ page, request }) => {
  const headers = await acceso(request, 'cliente');
  const previo = await (await request.get('/api/perfil', { headers })).json();
  try {
    await entrar(page, 'cliente'); await abrirCuenta(page);
    await page.getByRole('button', { name: 'Editar mi información', exact: true }).click();
    await page.getByRole('textbox', { name: 'Teléfono', exact: true }).fill('77770001');
    expect((await request.put('/api/perfil', { headers, data: {
      ...previo, telefono: '77770002', razonSocial: '', nit: '',
    } })).ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
    await expect(page.getByText('Tu borrador se conserva', { exact: false })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Teléfono', exact: true })).toHaveValue('77770001');
    await expect(page.getByRole('button', { name: 'Guardar cambios', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Cancelar edición', exact: true }).click();
    await page.getByRole('button', { name: 'Descartar edición', exact: true }).click();
    await page.getByRole('button', { name: 'Actualizar perfil', exact: true }).click();
    await expect(page.getByText('77770002', { exact: true }).first()).toBeVisible();
  } finally { await restaurarPerfil(request, headers, previo); }
});

async function servicioFinalizado(request, cliente, tecnico) {
  const post = async (ruta, headers, data) => {
    const r = await request.post(ruta, { headers, data });
    expect(r.ok(), `${ruta}: ${await r.text()}`).toBeTruthy(); return r;
  };
  const categorias = await (await request.get('/api/ordenes/categorias', { headers: cliente })).json();
  const creada = await request.post('/api/ordenes', { headers: cliente, multipart: {
    clave: randomUUID(), categoria: String(categorias.find(c => c.nombre === 'Plomería').id),
    descripcion: 'Servicio E2E aislado para verificar las calificaciones tras la conformidad.',
    latitud: '-16.50', longitud: '-68.135', referencia: 'Entrada de pruebas E2E, sin ubicación de usuarios reales.', urgencia: 'false',
  } });
  expect(creada.status()).toBe(201);
  const orden = (await creada.json()).id;
  expect((await request.put('/api/tecnicos/disponibilidad', { headers: tecnico, data: { disponible: true } })).ok()).toBeTruthy();
  await post(`/api/tecnicos/servicios/${orden}/aceptar`, tecnico, {});
  const { codigo } = await (await post(`/api/servicios/${orden}/atencion/codigo`, cliente, {})).json();
  await post(`/api/servicios/${orden}/atencion/llegada`, tecnico, { codigo });
  const { id: cotizacion } = await (await post(`/api/tecnicos/servicios/${orden}/cotizaciones`, tecnico, {
    clave: randomUUID(), motivo: 'Diagnóstico y reparación para comprobar conformidad y calificación.',
    items: [{ tipo: 'mano_obra', descripcion: 'Reparación y comprobación de la instalación', cantidad: 1, precioUnitario: 100 }],
  })).json();
  await post(`/api/ordenes/${orden}/cotizaciones/${cotizacion}/responder`, cliente, { acepta: true });
  await post(`/api/tecnicos/servicios/${orden}/reparacion`, tecnico, {});
  const atencion = async () => (await request.get(`/api/servicios/${orden}/atencion`, { headers: cliente })).json();
  const entrega = await request.post(`/api/servicios/${orden}/atencion/entrega`, { headers: tecnico, multipart: {
    revision: String((await atencion()).revision), trabajo: 'Se realizó la reparación y se verificó el funcionamiento de la instalación.',
    evidencia: { name: 'prueba-calificaciones.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nEvidencia privada E2E\n%%EOF') },
  } });
  expect(entrega.ok(), await entrega.text()).toBeTruthy();
  await post(`/api/servicios/${orden}/atencion/conformidad`, cliente, {
    revision: (await atencion()).revision, conforme: true, comentario: 'Confirmo el resultado del trabajo de prueba.',
  });
  expect((await atencion()).estado).toBe('finalizado');
  return orden;
}

for (const rol of ['cliente', 'empresa']) {
  test(`calificaciones ${rol}: servicio real finalizado, respuesta perdida, historial y contraparte`, async ({ page, request, browser }, info) => {
    const cliente = await acceso(request, rol), tecnico = await acceso(request, 'tecnico');
    const orden = await servicioFinalizado(request, cliente, tecnico);
    const comentario = `Atención clara y cuidadosa del servicio ${orden}.`;
    const ct = await browser.newContext({ baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081' });
    let envios = 0;
    try {
      if (rol === 'empresa') await page.setViewportSize({ width: 390, height: 844 });
      await entrar(page, rol); await abrirCuenta(page);
      await page.getByRole('button', { name: 'Ver mis calificaciones', exact: true }).click();
      await page.getByRole('button', { name: `Calificar servicio ${orden}`, exact: true }).click();
      await page.getByRole('button', { name: 'Calificar con 5 estrellas', exact: true }).focus();
      await page.getByRole('button', { name: 'Calificar con 5 estrellas', exact: true }).press('Enter');
      await page.getByRole('textbox', { name: 'Comentario (opcional)', exact: true }).fill(comentario);
      await expect(page.getByRole('button', { name: 'Mis datos', exact: true })).toBeDisabled();
      await page.route(`**/api/ordenes/${orden}/calificacion`, async ruta => {
        envios++;
        await ruta.fetch(); // Commit real; solo se pierde la respuesta al navegador.
        await ruta.abort('failed');
      });
      await page.getByRole('button', { name: 'Confirmar valoración', exact: true }).click();
      await page.getByRole('button', { name: 'Enviar valoración definitiva', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Comentario (opcional)', exact: true })).not.toBeEditable();
      await page.getByRole('button', { name: 'Comprobar si se guardó mi valoración', exact: true }).click();
      await expect(page.getByText('Tu valoración quedó registrada.', { exact: false })).toBeVisible();
      expect(envios).toBe(1);
      await expect(page.getByRole('button', { name: `Calificar servicio ${orden}`, exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: /^Emitidas \(/ }).click();
      await expect(page.getByText(`5 / 5 · ${comentario}`, { exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath(`valoracion-${rol}.png`), fullPage: true });

      const pt = await ct.newPage();
      await entrar(pt, 'tecnico'); await abrirCuenta(pt);
      await pt.getByRole('button', { name: 'Ver mis calificaciones', exact: true }).click();
      await pt.getByRole('button', { name: /^Recibidas \(/ }).click();
      await expect(pt.getByText(`5 / 5 · ${comentario}`, { exact: true })).toBeVisible();
      await pt.getByRole('button', { name: /^Pendientes \(/ }).click();
      await pt.getByRole('button', { name: `Calificar servicio ${orden}`, exact: true }).click();
      await pt.getByRole('button', { name: 'Calificar con 4 estrellas', exact: true }).click();
      await pt.getByRole('textbox', { name: 'Comentario (opcional)', exact: true }).fill(`Buena coordinación del servicio ${orden}.`);
      await pt.getByRole('button', { name: 'Confirmar valoración', exact: true }).click();
      await pt.getByRole('button', { name: 'Enviar valoración definitiva', exact: true }).click();
      await expect(pt.getByText('Tu valoración quedó registrada.', { exact: false })).toBeVisible();
      await page.getByRole('button', { name: /^Recibidas \(/ }).click();
      await expect(page.getByText(`4 / 5 · Buena coordinación del servicio ${orden}.`, { exact: true })).toBeVisible();
      const estado = await (await request.get(`/api/perfil/calificaciones/orden/${orden}`, { headers: cliente })).json();
      expect(estado.puntaje).toBe(5);
      expect(estado.permitida).toBe(false);
    } finally { await ct.close(); }
  });
}
