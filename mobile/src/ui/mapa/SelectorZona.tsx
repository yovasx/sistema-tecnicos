import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ubicacionActual } from '../../infrastructure/ubicacion/ubicacionActual';
import { AreaMapa, PuntoMapa } from './contrato';
import { Mapa } from './Mapa';
import { Texto } from '../Texto';
import { Aviso } from '../Aviso';
import { BotonPrimario } from '../BotonPrimario';
import { CampoTexto } from '../CampoTexto';

/** Editor geográfico compartido por alta y propuesta. No inicia seguimiento GPS. */
export function SelectorZona({ punto, referencia, nombre, radio, maximo = 50000, areas = [],
  bloqueado = false, onPunto, onRadio }: {
  punto: PuntoMapa | null; referencia?: PuntoMapa; nombre: string; radio: string; maximo?: number;
  areas?: AreaMapa[]; bloqueado?: boolean; onPunto: (p: PuntoMapa) => void; onRadio: (v: string) => void;
}) {
  const inicial = referencia ?? { latitud: -16.5, longitud: -68.13 };
  const [centro, setCentro] = useState<PuntoMapa>(punto ?? inicial);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [encuadre, setEncuadre] = useState(0);
  const vigente = useRef(true);
  const turno = useRef(0);
  const bloqueo = useRef(false);
  const actual = useRef({ bloqueado, onPunto }); actual.current = { bloqueado, onPunto };
  useEffect(() => { vigente.current = true; return () => { vigente.current = false; ++turno.current; }; }, []);
  useEffect(() => { if (bloqueado) ++turno.current; }, [bloqueado]);
  useEffect(() => { if (punto) setCentro(punto); }, [punto?.latitud, punto?.longitud]);
  const metros = Number(radio);
  const valido = /^\d+$/.test(radio) && metros >= 100 && metros <= maximo;
  async function ubicar() {
    if (bloqueo.current || actual.current.bloqueado) return;
    bloqueo.current = true; setBuscando(true); setError('');
    const generacion = ++turno.current;
    try {
      const p = await ubicacionActual();
      if (vigente.current && generacion === turno.current && !actual.current.bloqueado)
        actual.current.onPunto({ latitud: p.lat, longitud: p.lng });
    } catch (e) {
      if (vigente.current && generacion === turno.current)
        setError(e instanceof Error ? e.message : 'No pudimos localizarte. Elige el centro en el mapa.');
    } finally { bloqueo.current = false; if (vigente.current) setBuscando(false); }
  }
  const inactivo = bloqueado || buscando;
  return <View style={{ gap: 12 }}>
    <Texto>Elige el centro en el mapa y ajusta el radio. El círculo ámbar cambia con tu propuesta; las zonas azules siguen vigentes hasta la aprobación.</Texto>
    <Texto variante="caption">Usar GPS solicita un único punto con tu permiso. No activa el seguimiento ni cambia tu disponibilidad. En web requiere HTTPS o localhost.</Texto>
    <BotonPrimario titulo="Usar mi ubicación como centro" variante="secundario" cargando={buscando}
      deshabilitado={bloqueado} onPress={() => void ubicar()} />
    {error ? <Aviso tono="advertencia">{error}</Aviso> : null}
    <Mapa destino={punto ?? inicial} onCambiarCentro={setCentro} encuadre={encuadre}
      etiquetaPunto={punto ? 'Centro de la zona' : 'Elige el centro de la zona'}
      onSeleccionar={inactivo ? undefined : p => { setError(''); onPunto(p); }}
      areas={[...areas, ...(punto && valido ? [{ nombre: nombre.trim() || 'Zona propuesta',
        centro: punto, radioMetros: metros, propuesta: true }] : [])]} alto={350} />
    <BotonPrimario titulo="Usar el centro del mapa" variante="secundario" deshabilitado={inactivo}
      onPress={() => onPunto(centro)} />
    <BotonPrimario titulo="Ver toda la cobertura" variante="secundario" deshabilitado={inactivo}
      onPress={() => setEncuadre(v => v + 1)} />
    <Texto variante="caption">{punto ? 'Centro seleccionado. Puedes tocar otro lugar o mover el pin.'
      : 'Aún no elegiste un centro. El marcador inicial no confirma una zona.'} También puedes desplazar el mapa con el teclado y confirmar su centro.</Texto>
    <CampoTexto etiqueta={`Radio de cobertura en metros (100–${maximo})`} value={radio} keyboardType="number-pad"
      editable={!inactivo} onChangeText={onRadio} />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {[500, 1000, 3000, 5000, 10000].filter(v => v <= maximo).map(v =>
        <BotonPrimario key={v} titulo={v < 1000 ? `${v} m` : `${v / 1000} km`}
          variante={metros === v ? 'primario' : 'secundario'} deshabilitado={inactivo} onPress={() => onRadio(String(v))} />)}
    </View>
    <Texto variante="caption">{valido ? `Desde el centro hasta el borde: ${metros < 1000 ? `${metros} m` : `${metros / 1000} km`}.`
      : `Usa un radio entero entre 100 y ${maximo} metros.`} La cobertura es un área de atención, no una ruta ni una ubicación en vivo.</Texto>
  </View>;
}
