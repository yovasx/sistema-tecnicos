const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('../mobile/node_modules/typescript');

function cargar(archivo, modulos = {}, adicionales = {}) {
  const codigo = ts.transpileModule(fs.readFileSync(path.join(__dirname, archivo), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modulo = { exports: {} };
  vm.runInNewContext(codigo, { module: modulo, exports: modulo.exports,
    require: nombre => { assert(nombre in modulos, `Importación inesperada: ${nombre}`); return modulos[nombre]; },
    setInterval, clearInterval, ...adicionales });
  return modulo.exports;
}
test('la demostración empieza en el origen y termina exactamente en el destino', () => {
  const { puntoDemo, rutaDemo } = cargar('../mobile/src/domain/recorridoDemo.ts');
  assert.deepEqual(puntoDemo(0), rutaDemo[0]);
  assert.deepEqual(puntoDemo(1), rutaDemo.at(-1));
  assert.deepEqual(puntoDemo(-1), rutaDemo[0]);
  assert.deepEqual(puntoDemo(5), rutaDemo.at(-1));
});
test('la geometría vial se serializa sin HTML ejecutable ni credenciales', () => {
  const { datosMapa } = cargar('../mobile/src/ui/mapa/contrato.ts');
  const json = datosMapa({ destino: { latitud: -16.5, longitud: -68.135 },
    ruta: [{ latitud: -16.496, longitud: -68.139 }, { latitud: -16.5, longitud: -68.135 }],
    etiquetaPunto: '<script>privado</script>', encuadre: 2 });
  assert(!json.includes('<script>'));
  assert.equal(JSON.parse(json).ruta.length, 2);
  assert.equal(JSON.parse(json).encuadre, 2);
  assert(!json.includes('ticket')); assert(!json.includes('Authorization'));
});
test('el observador obtiene muestras nuevas estando quieto y se detiene sin entregar respuestas tardías', async () => {
  let tick, recibir, resolver, detenciones = 0;
  const envios = [];
  const muestra = { timestamp: Date.now(), coords: { latitude: -16.5, longitude: -68.135 } };
  const { observarUbicacion } = cargar('../mobile/src/infrastructure/ubicacion/observarUbicacion.ts', {
    'expo-location': { Accuracy: { High: 5 },
      watchPositionAsync: async (_o, fn) => { recibir = fn; return { remove() { detenciones++; } }; },
      getCurrentPositionAsync: async () => muestra },
    './lecturaGps': { leerPosicionGps: async () => muestra },
  }, { setInterval: fn => { tick = fn; return 1; }, clearInterval() {} });
  const sub = await observarUbicacion(p => envios.push(p), () => assert.fail('Error GPS inesperado'));
  await new Promise(setImmediate);
  const inicial = envios.length;
  await tick(); await new Promise(setImmediate);
  assert(envios.length > inicial, 'La señal debe renovarse con una lectura nueva sin movimiento');
  sub.remove(); recibir(muestra);
  const final = envios.length;
  await tick(); await Promise.resolve();
  assert.equal(envios.length, final); assert.equal(detenciones, 1);

  const atrasados = cargar('../mobile/src/infrastructure/ubicacion/observarUbicacion.ts', {
    'expo-location': { Accuracy: { High: 5 },
      watchPositionAsync: async () => ({ remove() {} }),
      getCurrentPositionAsync: () => new Promise(r => { resolver = r; }) },
    './lecturaGps': { leerPosicionGps: () => new Promise(r => { resolver = r; }) },
  }, { setInterval: () => 1, clearInterval() {} });
  const s = await atrasados.observarUbicacion(() => assert.fail('No entregar después de salir'), () => {});
  s.remove(); resolver(muestra); await Promise.resolve(); await Promise.resolve();
});
test('la lectura web prohíbe caché y conserva la fecha de captura original', async () => {
  let opciones;
  const { leerPosicionGps } = cargar('../mobile/src/infrastructure/ubicacion/lecturaGps.web.ts', {}, {
    window: { isSecureContext: true },
    navigator: { geolocation: { getCurrentPosition: (recibir, _error, o) => {
      opciones = o; recibir({ timestamp: 1234, coords: { latitude: -16.5, longitude: -68.135, accuracy: 5 } });
    } } },
  });
  const p = await leerPosicionGps();
  assert.equal(opciones.maximumAge, 0);
  assert.equal(opciones.timeout, 10000);
  assert.equal(p.timestamp, 1234);
});
test('seguimiento descarta coordenadas inválidas, capturas antiguas o futuras', () => {
  const { posicionReciente } = cargar('../mobile/src/domain/seguimiento.ts');
  const ahora = Date.now(), p = { latitud: -16.5, longitud: -68.135, precision: 10, actualizadoEn: new Date(ahora).toISOString() };
  assert(posicionReciente(p, ahora));
  for (const cambio of [
    { latitud: NaN }, { longitud: 181 }, { precision: 201 }, { precision: -1 },
    { actualizadoEn: 'fecha incorrecta' }, { actualizadoEn: new Date(ahora - 30000).toISOString() },
    { actualizadoEn: new Date(ahora + 6000).toISOString() },
  ]) assert(!posicionReciente({ ...p, ...cambio }, ahora));
});
test('contratos externos inválidos nunca se dibujan como posiciones ni rutas', () => {
  const { esSeguimiento, esRuta } = cargar('../mobile/src/domain/seguimiento.ts');
  const s = { orden: 1, estado: 'en_camino', tecnico: 'Técnico de prueba', vigente: false,
    clienteCompartiendo: false, clienteVigente: false, posicion: null, posicionCliente: null, etaMinutos: null, fichaTecnico: null };
  assert(esSeguimiento(s));
  assert(!esSeguimiento({ ...s, orden: '1' }));
  assert(!esSeguimiento({ ...s, estado: 'inventado' }));
  assert(!esSeguimiento({ ...s, posicion: { latitud: -16.5, longitud: -68.135 } }));
  assert(!esSeguimiento({ ...s, fichaTecnico: { nombre: 'Prueba', fotoUrl: 'https://ajeno.invalid/foto', promedio: null, totalCalificaciones: 0 } }));
  const r = { puntos: [{ latitud: -16.5, longitud: -68.135 }, { latitud: -16.496, longitud: -68.139 }], distanciaMetros: 900, duracionSegundos: 150 };
  assert(esRuta(r));
  assert(!esRuta({ ...r, distanciaMetros: -1 }));
  assert(!esRuta({ ...r, duracionSegundos: Infinity }));
  assert(!esRuta({ ...r, puntos: [] }));
});
test('distancia de acercamiento es geodésica, simétrica y no fabrica una ruta vial', () => {
  const { distanciaMetros, distanciaTexto } = cargar('../mobile/src/domain/seguimiento.ts');
  const a = { latitud: -16.5, longitud: -68.135 }, b = { latitud: -16.496, longitud: -68.139 };
  assert.equal(distanciaMetros(a, a), 0);
  assert.equal(distanciaMetros(a, b), distanciaMetros(b, a));
  assert(distanciaMetros(a, b) > 500 && distanciaMetros(a, b) < 700);
  assert.equal(distanciaTexto(30), '30 m');
  assert.equal(distanciaTexto(1234), '1.2 km');
});
test('una consulta puntual tardía no sobrescribe un snapshot más nuevo ni reaparece después de ocultar', async () => {
  const estados = [], efectos = [];
  let indice = 0, recibir, resolver;
  // Ejecutor mínimo de hooks: conserva estado/refs y limpia efectos al cambiar dependencias.
  const react = {
    useContext: () => null,
    useState: inicial => {
      const i = indice++;
      if (!(i in estados)) estados[i] = typeof inicial === 'function' ? inicial() : inicial;
      return [estados[i], v => { estados[i] = typeof v === 'function' ? v(estados[i]) : v; }];
    },
    useRef: inicial => {
      const i = indice++;
      if (!(i in estados)) estados[i] = { current: inicial };
      return estados[i];
    },
    useEffect: (fn, dependencias) => {
      const i = indice++, previo = estados[i];
      if (!previo || dependencias.some((d, n) => !Object.is(d, previo.dependencias[n]))) {
        previo?.limpiar?.();
        estados[i] = { dependencias };
        efectos.push(() => { estados[i].limpiar = fn(); });
      }
    },
  };
  const dominio = cargar('../mobile/src/domain/seguimiento.ts');
  const { useSeguimientoEnVivo } = cargar('../mobile/src/screens/servicios/useSeguimientoEnVivo.ts', {
    react,
    'react-native': { Platform: { OS: 'web' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    '@react-navigation/native': { NavigationContext: {} },
    '../../domain/seguimiento': dominio,
    '../../infrastructure/di': { hogarRepository: {
      conectar: (_o, fn) => { recibir = fn; return () => {}; },
      seguimiento: () => new Promise(r => { resolver = r; }),
    } },
  }, { document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    setInterval: () => 1, clearInterval() {} });
  function render(activo = true) {
    indice = 0;
    const vista = useSeguimientoEnVivo(7, activo);
    while (efectos.length) efectos.shift()();
    return vista;
  }
  render(); let vista = render();
  const snapshot = latitud => ({ orden: 7, estado: 'en_camino', vigente: true,
    posicion: { latitud, longitud: -68.135, precision: 10, actualizadoEn: new Date().toISOString() } });
  const antiguo = snapshot(-16.496), nuevo = snapshot(-16.499);
  const consulta = vista.actualizar();
  recibir(nuevo); resolver(antiguo); await consulta;
  vista = render();
  assert.equal(vista.datos.posicion.latitud, nuevo.posicion.latitud);
  const segunda = vista.actualizar();
  render(false); resolver(antiguo); await segunda;
  assert.equal(render(false).datos, null);
});
