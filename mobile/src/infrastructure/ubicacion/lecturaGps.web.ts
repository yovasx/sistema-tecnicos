import type { LocationObject } from 'expo-location';

/** Expo web permite caché infinita por defecto. Para seguimiento se exige una lectura nueva. */
export function leerPosicionGps(): Promise<LocationObject> {
  if (!window.isSecureContext) return Promise.reject(new Error('El GPS web necesita HTTPS o localhost.'));
  if (!navigator.geolocation) return Promise.reject(new Error('Este navegador no ofrece geolocalización.'));
  return new Promise((resolver, rechazar) => navigator.geolocation.getCurrentPosition(p => resolver({
    timestamp: p.timestamp,
    coords: { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy,
      altitude: p.coords.altitude, altitudeAccuracy: p.coords.altitudeAccuracy,
      heading: p.coords.heading, speed: p.coords.speed },
  }), () => rechazar(new Error('No pudimos obtener una ubicación nueva. Revisa el permiso y la señal GPS.')),
  { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }));
}
