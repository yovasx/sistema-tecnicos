import { useState, useEffect } from 'react';
import { View } from 'react-native';
import { puntoDemo, rutaDemo } from '../../domain/recorridoDemo';
import { Tarjeta } from '../../ui/Tarjeta';
import { Aviso } from '../../ui/Aviso';
import { Texto } from '../../ui/Texto';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Mapa } from '../../ui/mapa/Mapa';
import { useResponsive } from '../../theme/responsive';
import { useSeguimientoEnVivo } from './useSeguimientoEnVivo';

export function DemostracionRecorrido() {
  const [abierta, setAbierta] = useState(false);
  if (!__DEV__) return null;
  return <Tarjeta style={{ gap: 12 }}>
    <Texto variante="subtitulo">Demostración del seguimiento</Texto>
    <Texto variante="caption">Mira cómo se acerca un técnico de ejemplo. No crea solicitudes ni utiliza tu GPS.</Texto>
    <BotonPrimario titulo={abierta ? 'Cerrar demostración' : 'Ver demostración del recorrido'}
      variante="secundario" onPress={() => setAbierta(v => !v)} />
    {abierta ? <RecorridoDemo /> : null}
  </Tarjeta>;
}

function RecorridoDemo() {
  const { esDesktop } = useResponsive();
  const [paso, setPaso] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [encuadre, setEncuadre] = useState(0);
  // Habilitado=false: observa visibilidad, sin abrir un canal ni pedir GPS.
  const { visible } = useSeguimientoEnVivo(0, false);
  useEffect(() => {
    if (!reproduciendo || !visible || paso >= 100) return;
    const t = setInterval(() => setPaso(n => Math.min(100, n + 1)), 400);
    return () => clearInterval(t);
  }, [reproduciendo, visible, paso >= 100]);
  const tecnico = puntoDemo(paso / 100);
  const destino = rutaDemo[rutaDemo.length - 1];
  return <View style={{ gap: 12 }}>
    <Aviso tono="advertencia" titulo="DEMOSTRACIÓN · SIN GPS REAL">
      Técnico y destino ficticios. Recorrido ilustrativo, no una ruta vial.
      Ambas vistas se sincronizan en esta pantalla, sin WebSocket ni envíos al servidor.
    </Aviso>
    <Texto variante="cuerpoFuerte">{paso === 100 ? 'El técnico de ejemplo llegó al destino' : `Acercamiento de ejemplo: ${paso}%`}</Texto>
    <View style={{ height: 8, backgroundColor: '#e4e7ec', borderRadius: 8 }}>
      <View style={{ width: `${paso}%`, height: 8, backgroundColor: '#1a8754', borderRadius: 8 }} />
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      <BotonPrimario titulo={reproduciendo && paso < 100 ? 'Pausar demostración' : 'Iniciar demostración'}
        onPress={() => { if (paso === 100) setPaso(0); setReproduciendo(v => paso === 100 || !v); }} />
      <BotonPrimario titulo="Reiniciar demostración" variante="secundario"
        onPress={() => { setPaso(0); setReproduciendo(false); setEncuadre(n => n + 1); }} />
    </View>
    <View style={{ flexDirection: esDesktop ? 'row' : 'column', gap: 16 }}>
      {['Vista cliente / empresa', 'Vista del técnico'].map(titulo => <View key={titulo} style={{ flex: 1, gap: 8 }}>
        <Texto variante="subtitulo">{titulo}</Texto>
        <Mapa destino={destino} tecnico={tecnico} ruta={rutaDemo} rutaSimulada
          etiquetaPunto="Destino de ejemplo" alto={320} encuadre={encuadre} />
      </View>)}
    </View>
  </View>;
}
