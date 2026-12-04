import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { operacionRepository } from '../../infrastructure/di';
import { ubicacionActual } from '../../infrastructure/ubicacion/ubicacionActual';
import { Mapa } from './Mapa';
import { PuntoMapa } from './contrato';
import { Texto } from '../Texto';
import { Aviso } from '../Aviso';
import { BotonPrimario } from '../BotonPrimario';

/** El pin representa el lugar de atención, no un seguimiento del dispositivo. */
export function SelectorUbicacion({ punto, onElegir, bloqueado = false }: {
  punto: PuntoMapa | null; onElegir: (p: PuntoMapa) => void; bloqueado?: boolean;
}) {
  const [buscando, setBuscando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState('');
  const [centro, setCentro] = useState<PuntoMapa>(punto ?? { latitud: -16.5, longitud: -68.13 });
  const vigente = useRef(true);
  const turno = useRef(0);
  const bloqueo = useRef(false);
  const actuales = useRef({ bloqueado, onElegir });
  actuales.current = { bloqueado, onElegir };
  useEffect(() => { vigente.current = true; return () => { vigente.current = false; ++turno.current; }; }, []);
  useEffect(() => { if (bloqueado) ++turno.current; }, [bloqueado]);
  useEffect(() => { if (punto) setCentro(punto); }, [punto?.latitud, punto?.longitud]);

  async function ubicar(autorizar = false) {
    if (bloqueo.current || actuales.current.bloqueado) return;
    bloqueo.current = true; setBuscando(true); setError('');
    const generacion = ++turno.current;
    const activa = () => vigente.current && generacion === turno.current && !actuales.current.bloqueado;
    try {
      const preferencias = await operacionRepository.preferencias();
      if (!activa()) return;
      if (!preferencias.permitirGps) {
        if (!autorizar) { setConfirmar(true); return; }
        await operacionRepository.guardarPreferencias({ ...preferencias, permitirGps: true });
      }
      if (!activa()) return;
      setConfirmar(false);
      const p = await ubicacionActual();
      if (activa()) actuales.current.onElegir({ latitud: p.lat, longitud: p.lng });
    } catch (e) {
      if (activa()) setError(e instanceof Error ? e.message : 'No pudimos localizarte. Elige el lugar en el mapa.');
    } finally {
      bloqueo.current = false;
      if (vigente.current) setBuscando(false);
    }
  }

  return <View style={{ gap: 12 }}>
    <Texto variante="subtitulo">¿Dónde necesitas la atención?</Texto>
    <Texto>Usa tu ubicación o toca el mapa y ajusta el pin en la entrada de tu casa, empresa o sucursal.</Texto>
    <BotonPrimario titulo="Usar mi ubicación" cargando={buscando} deshabilitado={bloqueado}
      onPress={() => void ubicar()} />
    {confirmar ? <Aviso tono="info" titulo="GPS puntual">
      Tienes el GPS de formularios desactivado. Si lo permites, guardaremos esa preferencia y el dispositivo
      solicitará permiso. Solo obtendremos un punto; no se activa un seguimiento.
    </Aviso> : null}
    {confirmar ? <View style={{ gap: 8 }}>
      <BotonPrimario titulo="Permitir GPS puntual y ubicarme" cargando={buscando}
        deshabilitado={bloqueado} onPress={() => void ubicar(true)} />
      <BotonPrimario titulo="Prefiero elegir en el mapa" variante="secundario"
        deshabilitado={buscando || bloqueado} onPress={() => setConfirmar(false)} />
    </View> : null}
    {error ? <Aviso tono="advertencia">{error}</Aviso> : null}
    <Mapa destino={punto ?? { latitud: -16.5, longitud: -68.13 }}
      onCambiarCentro={setCentro}
      onSeleccionar={bloqueado || buscando ? undefined : p => { setError(''); onElegir(p); }}
      etiquetaPunto={punto ? 'Lugar de atención' : 'Toca para elegir el lugar'} alto={360} />
    <BotonPrimario titulo="Usar el centro del mapa" variante="secundario" deshabilitado={bloqueado || buscando}
      onPress={() => { setError(''); onElegir(centro); }} />
    <Texto variante="caption">También puedes desplazar el mapa y confirmar su centro, sin arrastrar el pin.
      En web, enfoca el mapa y usa las flechas del teclado.</Texto>
    <Texto variante="caption">{punto
      ? 'Lugar marcado. Revisa el pin y agrega la dirección o una referencia para encontrar la entrada.'
      : 'Aún no elegiste un lugar. El centro inicial del mapa no confirma una dirección.'}</Texto>
    <Texto variante="caption">El mapa consulta un proveedor externo. El GPS web requiere HTTPS o localhost.</Texto>
  </View>;
}
