const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('../mobile/node_modules/typescript');

function cargar(ruta) {
  const codigo = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../mobile/src', ruta), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modulo = { exports: {} };
  vm.runInNewContext(codigo, { module: modulo, exports: modulo.exports, Date, Intl, Number,
    require: nombre => { throw new Error(`Dependencia inesperada: ${nombre}`); } });
  return modulo.exports;
}
const fechas = cargar('domain/fechasBolivia.ts');
const { siguienteAccionServicio } = cargar('domain/siguienteAccionServicio.ts');

test('el calendario de Bolivia conserva el día local antes de medianoche', () => {
  assert.equal(fechas.fechaBolivia(0, new Date('2026-12-15T01:00:00Z')), '2026-12-14');
  assert.equal(fechas.fechaBolivia(30, new Date('2026-12-15T01:00:00Z')), '2026-11-14');
});
test('el reporte permite exactamente 366 días inclusivos y rechaza el siguiente', () => {
  assert.equal(fechas.rangoReporteValido('2024-01-01', '2024-12-31'), true);
  assert.equal(fechas.rangoReporteValido('2024-01-01', '2025-01-01'), false);
  assert.equal(fechas.rangoReporteValido('2026-01-01', '2026-01-01'), true);
});
test('rechaza fechas inexistentes, incompletas e invertidas', () => {
  for (const [desde,hasta] of [['2026-02-29','2026-03-01'],['2026-02-','2026-03-01'],
    ['2026-03-01','2026-02-01'],['0000-01-01','0000-01-02']]) {
    assert.equal(fechas.rangoReporteValido(desde,hasta),false);
  }
});
test('una reserva asignada no se presenta como un viaje iniciado', () => {
  assert.match(siguienteAccionServicio({ estado: 'solicitado', busqueda: 'asignada' }, 'cliente'), /aún no comenzó el viaje/);
});
test('una continuación en reparación muestra el trayecto de la visita', () => {
  assert.match(siguienteAccionServicio({ estado: 'en_reparacion', enTrayecto: true }, 'tecnico'), /GPS/);
});
test('una entrega pendiente no se presenta como servicio finalizado', () => {
  assert.match(siguienteAccionServicio({ estado: 'en_reparacion', conformidad: 'pendiente' }, 'tecnico'), /todavía no está finalizado/);
  assert.match(siguienteAccionServicio({ estado: 'en_reparacion', conformidad: 'observado' }, 'coordinacion'), /autorizas una corrección/);
});
test('la pausa no promete una reserva y el cierre permite revisar el historial', () => {
  assert.match(siguienteAccionServicio({ estado: 'en_reparacion', pausaMotivo: 'Repuesto' }, 'cliente'), /no reserva/);
  assert.match(siguienteAccionServicio({ estado: 'cancelado' }, 'cliente'), /historial se conserva/);
});
