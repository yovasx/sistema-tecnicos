import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { TipoCalificaciones, FilaCalificacion } from '../../domain/models/Hogar';
import { hogarRepository as repo } from '../../infrastructure/di';
import { useSesion } from '../../session/SesionProvider';
import { useConsulta } from '../useConsulta';
import { Aviso } from '../../ui/Aviso';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Estrellas } from '../../ui/Estrellas';
import { fechaHoraBolivia } from '../../ui/formato';
import { CalificarServicio } from '../cliente/CalificarServicio';
import { GestionesPanel } from '../servicios/GestionesPanel';

const nombres = { pendientes: 'Pendientes', recibidas: 'Recibidas', emitidas: 'Emitidas' };
export function ReputacionPropia({ onEdicion }: { onEdicion?: (v: boolean) => void }) {
  const { usuario } = useSesion();
  const [tipo, setTipo] = useState<TipoCalificaciones>('pendientes');
  const [pagina, setPagina] = useState(0);
  const [seleccionada, setSeleccionada] = useState<FilaCalificacion | null>(null);
  const [editando, setEditando] = useState(false);
  const [gestion, setGestion] = useState<{ orden: number; tipo: 'comentario' | 'error_valoracion' } | null>(null);
  const [mensaje, setMensaje] = useState('');
  const c = useConsulta(async () => {
    const [resumen, lista] = await Promise.all([repo.reputacion(), repo.calificaciones(tipo, pagina)]);
    return { resumen, lista };
  }, [tipo, pagina]);
  useEffect(() => { onEdicion?.(editando); return () => onEdicion?.(false); }, [editando, onEdicion]);
  const resumen = c.datos?.resumen;
  const totalTipo = (t: TipoCalificaciones) => !resumen ? '' : ` (${t === 'recibidas' ? resumen.total : t === 'pendientes' ? resumen.pendientes : resumen.emitidas})`;
  return <View style={{ gap: 16 }}>
    <Tarjeta style={{ gap: 12 }}>
      <Texto variante="subtitulo">Mis calificaciones</Texto>
      <Texto>Tu experiencia cuenta. Valora servicios finalizados y consulta tus valoraciones, sin reseñas públicas.</Texto>
      {resumen ? <>
        <Texto variante="titulo">{resumen.total ? `${resumen.promedio.toFixed(1)} / 5` : 'Sin calificaciones recibidas todavía'}</Texto>
        {resumen.total > 0 ? <Estrellas valor={resumen.promedio} /> : null}
        <Texto variante="caption">{resumen.total} recibidas · {resumen.emitidas} emitidas · {resumen.pendientes} pendientes de calificar</Texto>
        <Texto variante="caption">{resumen.ordenesFinalizadas} servicios finalizados · {resumen.ordenesCanceladas} cancelados</Texto>
        {resumen.total > 0 && resumen.total < 5 ? <Aviso>Hay pocas valoraciones. Lee las experiencias y su contexto;
          el promedio no es una certificación del servicio ni una medida concluyente del desempeño.</Aviso> : null}
        {resumen.distribucion.map(d => <Texto key={d.estrellas} variante="caption">{d.estrellas} estrellas: {d.cantidad}</Texto>)}
      </> : null}
      <Aviso>Solo los participantes de una orden finalizada pueden calificar a su contraparte. Una vez guardada, la puntuación no se edita. Los comentarios de esta sección son privados.</Aviso>
      <Texto variante="caption">La entrega del técnico no basta: la orden debe finalizar tras la conformidad del cliente o el cierre justificado correspondiente. Las canceladas no admiten valoración.</Texto>
      <Texto variante="caption">Las opiniones no producen sanciones automáticas. Si detectas un comentario inapropiado o un error,
        solicita revisión; no se reescribirá silenciosamente la puntuación.</Texto>
    </Tarjeta>
    {mensaje ? <Aviso tono="exito">{mensaje}</Aviso> : null}
    {gestion ? <>
      <BotonPrimario titulo="Volver a mis calificaciones" variante="secundario" deshabilitado={editando} onPress={() => setGestion(null)} />
      <GestionesPanel key={`${gestion.orden}:${gestion.tipo}`} orden={gestion.orden} tipos={[gestion.tipo]} onEdicion={setEditando} />
    </> : seleccionada ? <>
      <BotonPrimario titulo="Volver al historial de calificaciones" variante="secundario" deshabilitado={editando}
        onPress={() => setSeleccionada(null)} />
      <Texto variante="cuerpoFuerte">Servicio #{seleccionada.orden} · {seleccionada.categoria} · {seleccionada.contraparte}</Texto>
      <CalificarServicio key={seleccionada.orden} orden={seleccionada.orden} actual={null}
        tecnico={usuario?.rol === 'tecnico'} onEdicion={setEditando} onGuardada={() => {
          setSeleccionada(null); setEditando(false); setMensaje('Tu valoración quedó registrada. Gracias por compartir tu experiencia.'); c.actualizar();
        }} />
    </> : <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['pendientes', 'recibidas', 'emitidas'] as const).map(t => <BotonPrimario key={t}
          titulo={`${nombres[t]}${totalTipo(t)}`} variante={tipo === t ? 'primario' : 'secundario'} deshabilitado={c.cargando}
          onPress={() => { setTipo(t); setPagina(0); setMensaje(''); }} />)}
      </View>
      {c.error ? <Aviso tono="advertencia">{c.error}</Aviso> : null}
      <BotonPrimario titulo="Actualizar valoraciones" variante="secundario" deshabilitado={c.cargando} onPress={c.actualizar} />
      {c.cargando ? <ActivityIndicator /> : !c.error && c.datos ? <>
        {!c.datos.lista.total ? <Tarjeta><Texto>{tipo === 'pendientes'
          ? 'No tienes servicios pendientes de calificar. Las órdenes canceladas o todavía en atención no admiten valoración.'
          : tipo === 'recibidas' ? 'Aún no recibiste calificaciones. No se muestran puntuaciones inventadas.'
            : 'Todavía no enviaste calificaciones. Puedes hacerlo desde Pendientes al finalizar un servicio.'}</Texto></Tarjeta> : null}
        {c.datos.lista.elementos.map(f => <Tarjeta key={f.orden} style={{ gap: 10 }}>
          <Texto variante="cuerpoFuerte">Servicio #{f.orden} · {f.categoria}</Texto>
          <Texto>{tipo === 'recibidas' ? 'De' : 'Para'}: {f.contraparte}</Texto>
          {f.puntaje != null ? <><Estrellas valor={f.puntaje} /><Texto>{f.puntaje} / 5 · {f.comentario || 'Sin comentario'}</Texto></> : null}
          {tipo === 'recibidas' && f.comentario ? <BotonPrimario titulo={`Reportar comentario del servicio ${f.orden}`}
            variante="secundario" onPress={() => setGestion({ orden: f.orden, tipo: 'comentario' })} /> : null}
          {tipo === 'emitidas' ? <BotonPrimario titulo={`Solicitar revisión de valoración del servicio ${f.orden}`}
            variante="secundario" onPress={() => setGestion({ orden: f.orden, tipo: 'error_valoracion' })} /> : null}
          <Texto variante="caption">{f.fecha ? fechaHoraBolivia(f.fecha) : 'Fecha de finalización no registrada'}</Texto>
          {tipo === 'pendientes' ? <BotonPrimario titulo={`Calificar servicio ${f.orden}`} onPress={() => {
            setMensaje(''); setSeleccionada(f);
          }} /> : null}
        </Tarjeta>)}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <BotonPrimario titulo="Página anterior de valoraciones" variante="secundario" deshabilitado={pagina === 0}
            onPress={() => setPagina(p => p - 1)} />
          <Texto variante="caption">Página {pagina + 1} · {c.datos.lista.total} registros</Texto>
          <BotonPrimario titulo="Página siguiente de valoraciones" variante="secundario"
            deshabilitado={(pagina + 1) * 20 >= c.datos.lista.total} onPress={() => setPagina(p => p + 1)} />
        </View>
      </> : null}
    </>}
  </View>;
}
