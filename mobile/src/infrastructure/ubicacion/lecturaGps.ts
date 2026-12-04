import * as Location from 'expo-location';

export function leerPosicionGps() {
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
}
