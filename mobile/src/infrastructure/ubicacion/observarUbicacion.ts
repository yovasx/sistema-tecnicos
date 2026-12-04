import * as Location from 'expo-location';
import { leerPosicionGps } from './lecturaGps';

/** Watch para movimiento + lectura nueva cada 10 s si el dispositivo está quieto.
 * Nunca vuelve a fechar ni reenvía una muestra vieja para aparentar señal.
 */
export async function observarUbicacion(recibir: Location.LocationCallback, error: () => void) {
  let vigente = true, consultando = false;
  const opciones = { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 5000 };
  const sub = await Location.watchPositionAsync(opciones, p => { if (vigente) recibir(p); }, () => { if (vigente) error(); });
  async function consultar() {
    if (!vigente || consultando) return;
    consultando = true;
    try {
      const p = await leerPosicionGps();
      if (vigente) recibir(p);
    } catch { if (vigente) error(); }
    finally { consultando = false; }
  }
  void consultar();
  const t = setInterval(() => void consultar(), 10000);
  return { remove() { vigente = false; clearInterval(t); sub.remove(); } };
}
