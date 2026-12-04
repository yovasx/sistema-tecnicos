import * as Location from 'expo-location';
import { leerPosicionGps } from './lecturaGps';

/** Consulta puntual, con permiso explícito; nunca observa ni rastrea en segundo plano. */
export async function ubicacionActual(): Promise<{ lat: number; lng: number }> {
  const p = await muestraUbicacionActual();
  return { lat: p.latitud, lng: p.longitud };
}

export async function muestraUbicacionActual() {
  const permiso = await Location.requestForegroundPermissionsAsync();
  if (!permiso.granted) throw new Error('No autorizaste la ubicación. Puedes elegir el lugar tocando el mapa.');
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    const posicion = await Promise.race([
      leerPosicionGps(),
      new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error('No pudimos obtener tu ubicación. Elige el lugar en el mapa.')), 15000);
      }),
    ]);
    return { latitud: posicion.coords.latitude, longitud: posicion.coords.longitude,
      precision: posicion.coords.accuracy, capturadoEn: new Date(posicion.timestamp).toISOString() };
  } finally { clearTimeout(temporizador); }
}
