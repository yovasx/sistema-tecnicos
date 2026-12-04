import { useState } from 'react';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { MapaTrayecto } from '../servicios/MapaTrayecto';
import { useSeguimientoEnVivo } from '../servicios/useSeguimientoEnVivo';

export function SeguimientoClienteTecnico({ orden, latitud, longitud, estadoOrden, enTrayecto }: {
  orden: number; latitud: number; longitud: number; estadoOrden: string; enTrayecto: boolean;
}) {
  const [cerrado, setCerrado] = useState(false);
  const [verDestino, setVerDestino] = useState(false);
  const cerrada = estadoOrden === 'finalizado' || estadoOrden === 'cancelado';
  const abierto = enTrayecto ? !cerrado : verDestino;
  const vivo = useSeguimientoEnVivo(orden, abierto && enTrayecto);
  return <Tarjeta style={{ gap: 12 }}>
    <Texto variante="subtitulo">{enTrayecto ? 'Tu recorrido hacia el cliente' : 'Lugar de atención'}</Texto>
    <Texto>{enTrayecto ? 'Activa tu GPS para verte en el mapa y compartir tu avance con el cliente o empresa.'
      : cerrada ? 'El seguimiento está cerrado. Solo puedes consultar el lugar registrado de esta atención.'
        : 'La reserva no inicia el viaje. El seguimiento se habilita al iniciar el trayecto.'}</Texto>
    <BotonPrimario titulo={abierto ? 'Ocultar mapa del trayecto' : 'Ver mapa del trayecto'} variante="secundario"
      onPress={() => enTrayecto ? setCerrado(v => !v) : setVerDestino(v => !v)} />
    {abierto && (vivo.activo || !enTrayecto) ? <>
      {enTrayecto ? <Texto accessibilityLiveRegion="polite">{vivo.estado || 'Conectando al seguimiento…'}</Texto> : null}
      <MapaTrayecto orden={orden} destino={{ latitud, longitud }} tecnico={vivo.posicion}
        cliente={vivo.cliente} activo={vivo.activo} />
      {enTrayecto ? <>
        <Texto variante="caption">{vivo.cliente ? 'El cliente comparte su ubicación actual (círculo azul).'
          : 'El pin indica la dirección registrada. El cliente no comparte una ubicación reciente.'}</Texto>
        <BotonPrimario titulo="Actualizar posición" variante="secundario" cargando={vivo.consultando}
          onPress={() => void vivo.actualizar()} />
      </> : null}
    </> : null}
  </Tarjeta>;
}
