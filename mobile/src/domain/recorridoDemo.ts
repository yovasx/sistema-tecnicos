/** Datos sintéticos públicos. No representan una orden ni una ruta vial calculada. */
export const rutaDemo = [
  { latitud: -16.4938, longitud: -68.1392 },
  { latitud: -16.4952, longitud: -68.1380 },
  { latitud: -16.4963, longitud: -68.1386 },
  { latitud: -16.4976, longitud: -68.1371 },
  { latitud: -16.4984, longitud: -68.1376 },
  { latitud: -16.4995, longitud: -68.1361 },
  { latitud: -16.5000, longitud: -68.1350 },
];
export function puntoDemo(progreso: number) {
  const valor = Math.max(0, Math.min(1, Number.isFinite(progreso) ? progreso : 0)) * (rutaDemo.length - 1);
  const i = Math.min(rutaDemo.length - 2, Math.floor(valor)), fraccion = valor - i;
  const a = rutaDemo[i], b = rutaDemo[i + 1];
  return { latitud: a.latitud + (b.latitud - a.latitud) * fraccion,
    longitud: a.longitud + (b.longitud - a.longitud) * fraccion };
}
