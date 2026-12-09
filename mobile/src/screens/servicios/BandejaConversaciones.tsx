import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { operacionRepository as repo } from '../../infrastructure/di';
import { useConsulta } from '../useConsulta';
import { useActualizacionVisible } from '../useActualizacionVisible';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Chip } from '../../ui/Chip';
import { fechaHoraBolivia } from '../../ui/formato';
import { ConversacionServicio } from './ConversacionServicio';

export function BandejaConversaciones() {
  const [pagina, setPagina] = useState(0);
  const [orden, setOrden] = useState<number | null>(null);
  const [editando, setEditando] = useState(false);
  const c = useConsulta(() => repo.conversaciones(pagina), [pagina]);
  useActualizacionVisible(c.actualizar, c.cargando || orden !== null, 5000);
  if (orden !== null) return <Tarjeta style={{ gap: 14 }}>
    <BotonPrimario titulo="Volver a conversaciones" variante="secundario" deshabilitado={editando}
      onPress={() => { setOrden(null); c.actualizar(); }} />
    <ConversacionServicio key={orden} orden={orden} onEdicion={setEditando} />
  </Tarjeta>;
  return <View style={{ gap: 12 }}>
    <Texto variante="subtitulo">Mis conversaciones</Texto>
    <Texto>Habla con el participante asignado a cada servicio. El chat se habilita al asignar un técnico; no requiere compartir GPS.</Texto>
    {c.error ? <Aviso tono="advertencia">{c.error}</Aviso> : null}
    <BotonPrimario titulo="Actualizar conversaciones" variante="secundario" deshabilitado={c.cargando} onPress={c.actualizar} />
    {c.cargando && !c.datos ? <ActivityIndicator /> : null}
    {!c.cargando && c.datos?.total === 0 ? <Aviso>Aún no tienes conversaciones. Cuando una solicitud tenga técnico asignado aparecerá aquí.</Aviso> : null}
    {c.datos?.elementos.map(c => <Tarjeta key={c.orden} style={{ gap: 10 }}>
      <Texto variante="cuerpoFuerte">Servicio #{c.orden} · {c.categoria}</Texto>
      <Texto>{c.participante}</Texto>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip texto={c.abierta ? 'Conversación abierta' : 'Solo historial'} />
        {c.noLeidos > 0 ? <Chip texto={`${c.noLeidos} sin leer`} tono="advertencia" /> : null}
      </View>
      <Texto variante="caption">Última actividad: {fechaHoraBolivia(c.actualizadoEn)}</Texto>
      <BotonPrimario titulo={`Abrir chat del servicio ${c.orden}`} onPress={() => setOrden(c.orden)} />
    </Tarjeta>)}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      <BotonPrimario titulo="Conversaciones anteriores" variante="secundario" deshabilitado={pagina === 0 || c.cargando}
        onPress={() => setPagina(p => p - 1)} />
      <BotonPrimario titulo="Más conversaciones" variante="secundario" deshabilitado={!c.datos || (pagina + 1) * 20 >= c.datos.total || c.cargando}
        onPress={() => setPagina(p => p + 1)} />
    </View>
  </View>;
}
