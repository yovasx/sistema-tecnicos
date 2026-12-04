import type { RutaServicio, Seguimiento } from './models/Hogar';

export interface PuntoGeografico { latitud: number; longitud: number }
export function puntoGeografico(p: unknown): p is PuntoGeografico {
  return !!p && typeof p === 'object' && 'latitud' in p && 'longitud' in p
    && typeof p.latitud === 'number' && Number.isFinite(p.latitud) && Math.abs(p.latitud) <= 90
    && typeof p.longitud === 'number' && Number.isFinite(p.longitud) && Math.abs(p.longitud) <= 180;
}
function posicionValida(p: unknown): p is NonNullable<Seguimiento['posicion']> {
  return puntoGeografico(p) && 'actualizadoEn' in p && typeof p.actualizadoEn === 'string'
    && Number.isFinite(Date.parse(p.actualizadoEn)) && 'precision' in p
    && (p.precision === null || (typeof p.precision === 'number' && Number.isFinite(p.precision)
      && p.precision >= 0 && p.precision <= 200));
}
export function posicionReciente(p: Seguimiento['posicion'], ahora = Date.now()) {
  return posicionValida(p) && Date.parse(p.actualizadoEn) > ahora - 30000
    && Date.parse(p.actualizadoEn) <= ahora + 5000;
}
export function esSeguimiento(d: unknown): d is Seguimiento {
  if (!d || typeof d !== 'object') return false;
  const s = d as Seguimiento;
  return Number.isSafeInteger(s.orden) && s.orden > 0
    && ['solicitado', 'en_camino', 'en_diagnostico', 'en_reparacion', 'finalizado', 'cancelado'].includes(s.estado)
    && (s.tecnico === null || typeof s.tecnico === 'string')
    && typeof s.vigente === 'boolean' && typeof s.clienteCompartiendo === 'boolean' && typeof s.clienteVigente === 'boolean'
    && (s.posicion === null || posicionValida(s.posicion)) && (s.posicionCliente === null || posicionValida(s.posicionCliente))
    && (s.etaMinutos === null || (Number.isSafeInteger(s.etaMinutos) && s.etaMinutos > 0))
    && (s.fichaTecnico === null || (!!s.fichaTecnico && typeof s.fichaTecnico.nombre === 'string'
      && (s.fichaTecnico.fotoUrl === null || /^\/api\/avatares\/[a-f0-9-]{36}\.(jpg|jpeg|png)$/.test(s.fichaTecnico.fotoUrl))
      && Number.isSafeInteger(s.fichaTecnico.totalCalificaciones) && s.fichaTecnico.totalCalificaciones >= 0
      && (s.fichaTecnico.promedio === null || (Number.isFinite(s.fichaTecnico.promedio)
        && s.fichaTecnico.promedio >= 1 && s.fichaTecnico.promedio <= 5))));
}
export function esRuta(d: unknown): d is RutaServicio {
  if (!d || typeof d !== 'object') return false;
  const r = d as RutaServicio;
  return Number.isFinite(r.distanciaMetros) && r.distanciaMetros >= 0
    && Number.isFinite(r.duracionSegundos) && r.duracionSegundos >= 0
    && Array.isArray(r.puntos) && r.puntos.length >= 2 && r.puntos.length <= 10000 && r.puntos.every(puntoGeografico);
}
export function distanciaMetros(a: PuntoGeografico, b: PuntoGeografico) {
  const lat = (b.latitud - a.latitud) * Math.PI / 180, lng = (b.longitud - a.longitud) * Math.PI / 180;
  const h = Math.sin(lat / 2) ** 2 + Math.cos(a.latitud * Math.PI / 180)
    * Math.cos(b.latitud * Math.PI / 180) * Math.sin(lng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function distanciaTexto(metros: number) {
  return metros < 1000 ? `${Math.round(metros)} m` : `${(metros / 1000).toFixed(1)} km`;
}
