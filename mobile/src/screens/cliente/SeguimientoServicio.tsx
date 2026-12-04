import { useState } from 'react';
import { Image } from 'react-native';
import { urlApi } from '../../infrastructure/http/HogarApiRepository';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { useCompartirUbicacion } from './useCompartirUbicacion';
import { useSeguimientoEnVivo } from '../servicios/useSeguimientoEnVivo';
import { MapaTrayecto } from '../servicios/MapaTrayecto';
import { fechaHoraBolivia } from '../../ui/formato';

export function SeguimientoServicio({ orden, latitud, longitud, estadoOrden, enTrayecto }: {
  orden: number; latitud: number; longitud: number; estadoOrden: string; enTrayecto: boolean;
}) {
  const [cerrado, setCerrado] = useState(false);
  const [confirmarGps, setConfirmarGps] = useState(false);
  const cerrada = estadoOrden === 'finalizado' || estadoOrden === 'cancelado';
  const vivo = useSeguimientoEnVivo(orden, enTrayecto && !cerrado);
  const activo = vivo.activo && (!vivo.datos || vivo.datos.estado === 'en_camino');
  const gps = useCompartirUbicacion(orden, activo);
  return <Tarjeta style={{ gap: 12 }}>
    <Texto variante="subtitulo">{enTrayecto ? 'Tu técnico en camino' : 'Seguimiento de la visita'}</Texto>
    {!enTrayecto ? <Texto>{cerrada ? 'El seguimiento está cerrado. No se comparte ubicación fuera del trayecto.'
      : 'Cuando el técnico inicie su visita, podrás ver aquí cómo se acerca. Una solicitud o reserva pendiente todavía no es un viaje.'}</Texto> : <>
      <Texto>La ubicación se actualiza automáticamente. No necesitas compartir tu GPS para ver al técnico.</Texto>
      <BotonPrimario titulo={cerrado ? 'Ver técnico en el mapa' : 'Ocultar mapa del técnico'}
        variante="secundario" onPress={() => { setCerrado(v => !v); setConfirmarGps(false); }} />
      {activo ? <>
        <Texto accessibilityLiveRegion="polite">{vivo.estado || 'Conectando al seguimiento…'}</Texto>
        {vivo.datos?.fichaTecnico ? <>
          {vivo.datos.fichaTecnico.fotoUrl ? <Image source={{ uri: urlApi(vivo.datos.fichaTecnico.fotoUrl) }}
            accessibilityLabel="Foto del técnico asignado" style={{ width: 56, height: 56, borderRadius: 28 }} /> : null}
          <Texto variante="cuerpoFuerte">{vivo.datos.fichaTecnico.nombre}</Texto>
          <Texto variante="caption">{vivo.datos.fichaTecnico.totalCalificaciones && vivo.datos.fichaTecnico.promedio != null
            ? `${vivo.datos.fichaTecnico.promedio.toFixed(1)} / 5 · ${vivo.datos.fichaTecnico.totalCalificaciones} valoraciones`
            : 'Sin valoraciones registradas'}</Texto>
        </> : null}
        <MapaTrayecto orden={orden} destino={{ latitud, longitud }} tecnico={vivo.posicion}
          cliente={gps.posicion} activo={activo} />
        {vivo.posicion ? <Texto variante="caption">Última señal: {fechaHoraBolivia(vivo.posicion.actualizadoEn)}</Texto>
          : <Aviso tono="info">Esperando que el técnico active su GPS o recupere la señal. No se muestra una posición ficticia.</Aviso>}
        <BotonPrimario titulo="Actualizar posición" variante="secundario" cargando={vivo.consultando}
          onPress={() => void vivo.actualizar()} />
        <Texto variante="caption">Opcional: comparte tu posición actual solo con el técnico asignado, mientras
          esta pantalla esté visible. No cambia la dirección del servicio ni guarda tu recorrido.</Texto>
        {gps.mensaje ? <Texto>{gps.mensaje}</Texto> : null}
        {gps.compartiendo ? <BotonPrimario titulo="Dejar de compartir mi ubicación" variante="secundario"
          deshabilitado={gps.ocupado} onPress={() => void gps.detener()} />
          : <BotonPrimario titulo="Compartir mi ubicación con el técnico" variante="secundario"
            deshabilitado={gps.ocupado || confirmarGps} onPress={() => setConfirmarGps(true)} />}
        {confirmarGps ? <>
          <Aviso tono="advertencia">Tu ubicación precisa se enviará al técnico de esta visita.
            Puedes detenerla en cualquier momento.</Aviso>
          <BotonPrimario titulo="Confirmar y solicitar permiso GPS" cargando={gps.ocupado}
            onPress={() => { setConfirmarGps(false); void gps.iniciar(); }} />
          <BotonPrimario titulo="No compartir" variante="secundario" onPress={() => setConfirmarGps(false)} />
        </> : null}
      </> : null}
    </>}
  </Tarjeta>;
}
