import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { RutaServicio } from '../../domain/models/Hogar';
import { hogarRepository } from '../../infrastructure/di';
import { PuntoMapa } from '../../ui/mapa/contrato';
import { Mapa } from '../../ui/mapa/Mapa';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Chip } from '../../ui/Chip';
import { distanciaMetros, distanciaTexto } from '../../domain/seguimiento';
import { useResponsive } from '../../theme/responsive';
import { fechaHoraBolivia } from '../../ui/formato';

interface CalculoRuta { datos: RutaServicio; origen: PuntoMapa; calculadaEn: number }

export function MapaTrayecto({ orden, destino, tecnico, cliente, activo }: {
  orden: number; destino: PuntoMapa; tecnico: PuntoMapa | null; cliente?: PuntoMapa | null; activo: boolean;
}) {
  const [autorizar, setAutorizar] = useState(false);
  const { esDesktop } = useResponsive();
  const [ruta, setRuta] = useState<CalculoRuta | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [encuadre, setEncuadre] = useState(0);
  const [ahora, setAhora] = useState(Date.now());
  const [proximaConsulta, setProximaConsulta] = useState(0);
  const ultimaConsulta = useRef(0);
  const recalcular = useRef<() => void>(() => {});
  const posicion = useRef(tecnico);
  posicion.current = tecnico;
  const disponible = activo && !!tecnico;
  useEffect(() => {
    if (!activo) return;
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [activo]);
  useEffect(() => {
    setRuta(null); setError(''); setCargando(false);
    if (!autorizar || !disponible) return;
    let vigente = true, consulta = false;
    let anterior: CalculoRuta | null = null;
    async function calcular(forzar = false) {
      const p = posicion.current;
      if (!p || consulta || !vigente || Date.now() < ultimaConsulta.current + 35000) return;
      // No volver a consultar al proveedor si el técnico permanece en el mismo lugar.
      if (!forzar && anterior && distanciaMetros(p, anterior.origen) < 40 && Date.now() - anterior.calculadaEn < 90000) return;
      consulta = true; setCargando(true);
      ultimaConsulta.current = Date.now(); setProximaConsulta(ultimaConsulta.current + 35000);
      try {
        const r = await hogarRepository.ruta(orden);
        if (vigente) {
          anterior = { datos: r, origen: p, calculadaEn: Date.now() };
          setRuta(anterior); setError(''); setAhora(Date.now());
        }
      } catch (e) {
        if (vigente) { setRuta(null); setError(e instanceof Error ? e.message : 'La ruta no está disponible.'); }
      } finally { consulta = false; if (vigente) setCargando(false); }
    }
    recalcular.current = () => void calcular(true);
    void calcular();
    const t = setInterval(() => void calcular(), 5000);
    return () => { vigente = false; recalcular.current = () => {}; clearInterval(t); };
  }, [orden, autorizar, disponible]);
  const actual = disponible && autorizar && ruta && ahora - ruta.calculadaEn < 90000
    && tecnico && distanciaMetros(tecnico, ruta.origen) < 300 ? ruta : null;
  const espera = Math.max(0, Math.ceil((proximaConsulta - ahora) / 1000));
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      <Chip texto={tecnico && activo ? 'GPS reciente' : 'Esperando GPS del técnico'} tono={tecnico && activo ? 'exito' : 'advertencia'} />
      <Chip texto="Destino: lugar de atención" />
    </View>
    {disponible && tecnico ? <Texto variante="cuerpoFuerte">
      Distancia al lugar de atención: {distanciaTexto(distanciaMetros(tecnico, destino))} en línea recta
    </Texto> : null}
    <Mapa destino={destino} tecnico={activo ? tecnico : null} cliente={activo ? cliente : null}
      ruta={actual?.datos.puntos} encuadre={encuadre} etiquetaPunto="Casa / empresa · Lugar de atención" alto={esDesktop ? 420 : 300} />
    <BotonPrimario titulo="Centrar recorrido" variante="secundario" onPress={() => setEncuadre(n => n + 1)} />
    {actual ? <>
      <Texto variante="cuerpoFuerte">Ruta orientativa: {distanciaTexto(actual.datos.distanciaMetros)} · {Math.max(1, Math.ceil(actual.datos.duracionSegundos / 60))} min sin tráfico</Texto>
      <Texto variante="caption">Cálculo: {fechaHoraBolivia(new Date(actual.calculadaEn).toISOString())}.
        Distancia y tiempo del último cálculo, no una hora de llegada confirmada.</Texto>
    </> : autorizar && disponible && !cargando && !error ? <Texto>La ruta está pendiente de actualizarse.</Texto> : null}
    {!autorizar ? <>
      <Texto variante="caption">Para dibujar la ruta por calles se enviarán la posición del técnico y el lugar
        de atención al proveedor de rutas configurado (OSRM en la demo). No se envían nombres ni credenciales.
        No incluye tráfico ni garantiza una hora de llegada.</Texto>
      <BotonPrimario titulo="Autorizar y mostrar ruta por calles" variante="secundario"
        deshabilitado={!disponible} onPress={() => setAutorizar(true)} />
    </> : <View style={{ gap: 8 }}>
      <BotonPrimario titulo="Recalcular ruta" variante="secundario" cargando={cargando}
        deshabilitado={!disponible || espera > 0} onPress={() => recalcular.current()} />
      {espera > 0 && disponible ? <Texto variante="caption">Puedes recalcular en {espera} s.</Texto> : null}
      <BotonPrimario titulo="Dejar de consultar la ruta" variante="secundario"
        onPress={() => { setAutorizar(false); setRuta(null); }} />
    </View>}
    {cargando ? <Texto>Calculando ruta por calles…</Texto> : null}
    {error && autorizar ? <Aviso tono="advertencia">{error}</Aviso> : null}
    <Texto variante="caption">El destino es la dirección confirmada del servicio, no la posición móvil del cliente.
      Azul: lugar de atención y ubicación opcional del cliente. Verde: técnico.
      Sin señal reciente se ocultan el técnico y la ruta. La llegada se confirma con el código del cliente.</Texto>
  </View>;
}
