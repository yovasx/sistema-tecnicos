import { useState } from 'react';
import { View } from 'react-native';
import { planificacionRepository as repo, gestionLocalRepository } from '../../infrastructure/di';
import { useSesion } from '../../session/SesionProvider';
import { useConsulta } from '../useConsulta';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { MarcoContenido } from '../../ui/MarcoContenido';
import { Encabezado } from '../../ui/Encabezado';
import { CampoTexto } from '../../ui/CampoTexto';
import { CampoFecha } from '../../ui/CampoFecha';
import { FiltroAdmin } from '../../ui/admin/FiltroAdmin';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { fechaHoraBolivia } from '../../ui/formato';
import { Visita } from '../../domain/models/Planificacion';

export function hoyBolivia() {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(k => partes.find(p => p.type === k)?.value).join('-');
}
export function AgendaScreen() { return <MarcoContenido><AgendaContenido /></MarcoContenido>; }
export function AgendaContenido() {
  const { usuario } = useSesion();
  const admin = usuario?.rol === 'administrador';
  const [desde, setDesde] = useState(hoyBolivia);
  const [hasta, setHasta] = useState(hoyBolivia);
  const [filtros, setFiltros] = useState({ desde, hasta, tecnico: undefined as number | undefined });
  const c = useConsulta(() => repo.agenda(filtros.desde, filtros.hasta, filtros.tecnico), [filtros]);
  const [formulario, setFormulario] = useState<'visita' | 'horario' | 'configuracion' | null>(null);
  const [orden, setOrden] = useState('');
  const [tecnico, setTecnico] = useState('');
  const [inicio, setInicio] = useState('');
  const [fin, setFin] = useState('');
  const [dia, setDia] = useState('1');
  const [horaDesde, setHoraDesde] = useState('08:00');
  const [horaHasta, setHoraHasta] = useState('18:00');
  const [motivo, setMotivo] = useState('');
  const [margen, setMargen] = useState('15');
  const [duracion, setDuracion] = useState('90');
  const [accion, setAccion] = useState<{ visita: Visita; accion: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  useCambiosSinGuardar(!!formulario || !!accion, ocupado);
  async function ejecutar(fn: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true); setError(''); setExito('');
    try { await fn(); setFormulario(null); setAccion(null); setMotivo(''); c.actualizar(); setExito('La agenda se actualizó.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos actualizar la agenda.'); }
    finally { setOcupado(false); }
  }
  const bloqueado = ocupado || !!formulario || !!accion;
  return <View style={{ gap: 18 }}>
    <Encabezado titulo="Agenda de visitas" subtitulo="Horarios de Bolivia. La orden conserva su responsable aunque tenga varias visitas." />
    <View style={fila}><CampoFecha etiqueta="Desde" value={desde} onChange={setDesde} deshabilitado={bloqueado} />
      <CampoFecha etiqueta="Hasta" value={hasta} onChange={setHasta} deshabilitado={bloqueado} /></View>
    {admin ? <FiltroAdmin etiqueta="Filtrar técnico" valor={String(filtros.tecnico ?? '')} deshabilitado={bloqueado}
      opciones={[['', 'Todos'], ...(c.datos?.tecnicos.map(t => [String(t.id), t.nombre] as const) ?? [])]}
      onChange={v => setFiltros(f => ({ ...f, tecnico: v ? Number(v) : undefined }))} /> : null}
    <BotonPrimario titulo="Consultar agenda" variante="secundario" deshabilitado={bloqueado || !desde || !hasta}
      onPress={() => setFiltros(f => ({ ...f, desde, hasta }))} />
    {c.error || error ? <Aviso tono="peligro">{error || c.error}</Aviso> : null}
    {exito ? <Aviso tono="exito">{exito}</Aviso> : null}
    <Aviso>Una reserva no significa que el técnico esté en camino. Las propuestas vencen en 30 minutos
      o al comenzar su horario. Si una visita se prolonga, coordinación debe revisar los compromisos siguientes.</Aviso>
    {c.datos ? <Texto variante="caption">Margen entre reservas: {c.datos.configuracion.margenMinutos} min.
      Una atención inmediata necesita {c.datos.configuracion.duracionInmediataMinutos} min libres previstos.
      Las visitas activas aparecen aunque estén fuera del filtro. Hasta {c.datos.limite} registros.</Texto> : null}
    {admin && !formulario && !accion ? <View style={fila}>
      <BotonPrimario titulo="Proponer visita" deshabilitado={ocupado} onPress={() => setFormulario('visita')} />
      <BotonPrimario titulo="Registrar horario laboral" variante="secundario" deshabilitado={ocupado} onPress={() => setFormulario('horario')} />
      <BotonPrimario titulo="Configurar margen y duración" variante="secundario" deshabilitado={ocupado} onPress={() => setFormulario('configuracion')} />
    </View> : null}
    {formulario ? <Tarjeta style={{ gap: 12 }}>
      <Texto variante="subtitulo">{formulario === 'visita' ? 'Propuesta de visita' : formulario === 'horario' ? 'Horario laboral' : 'Configuración operativa'}</Texto>
      {formulario !== 'configuracion' ? <FiltroAdmin etiqueta="Técnico" valor={tecnico} deshabilitado={ocupado}
        opciones={[['', 'Selecciona'], ...(c.datos?.tecnicos.map(t => [String(t.id), t.nombre] as const) ?? [])]} onChange={setTecnico} /> : null}
      {formulario === 'visita' ? <>
        <CampoTexto etiqueta="Número de orden" value={orden} keyboardType="number-pad" editable={!ocupado} onChangeText={setOrden} />
        <CampoFecha etiqueta="Inicio previsto" tipo="datetime-local" value={inicio} onChange={setInicio} deshabilitado={ocupado} />
        <CampoFecha etiqueta="Fin previsto" tipo="datetime-local" value={fin} onChange={setFin} deshabilitado={ocupado} />
      </> : formulario === 'horario' ? <>
        <FiltroAdmin etiqueta="Día" valor={dia} onChange={setDia} deshabilitado={ocupado}
          opciones={['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((d, i) => [String(i + 1), d] as const)} />
        <CampoFecha etiqueta="Entrada" tipo="time" value={horaDesde} onChange={setHoraDesde} deshabilitado={ocupado} />
        <CampoFecha etiqueta="Salida" tipo="time" value={horaHasta} onChange={setHoraHasta} deshabilitado={ocupado} />
      </> : <>
        <CampoTexto etiqueta="Margen en minutos (0–120)" value={margen} keyboardType="number-pad" editable={!ocupado} onChangeText={setMargen} />
        <CampoTexto etiqueta="Duración prevista inmediata (15–480 min)" value={duracion} keyboardType="number-pad" editable={!ocupado} onChangeText={setDuracion} />
      </>}
      {formulario !== 'horario' ? <CampoTexto etiqueta="Motivo" value={motivo} maxLength={1000} multiline editable={!ocupado} onChangeText={setMotivo} /> : null}
      <BotonPrimario titulo="Guardar" cargando={ocupado} deshabilitado={formulario === 'horario' ? !tecnico : motivo.trim().length < 10}
        onPress={() => void ejecutar(async () => {
          if (formulario === 'horario') await repo.horario(Number(tecnico), Number(dia), horaDesde, horaHasta);
          else if (formulario === 'configuracion') await repo.configuracion(Number(margen), Number(duracion), motivo.trim());
          else {
            if (!tecnico || !orden || !inicio || !fin) throw new Error('Selecciona técnico, orden y horario.');
            const a = await gestionLocalRepository.atencion(Number(orden));
            await repo.proponer(Number(orden), { tecnico: Number(tecnico), revision: a.revision, inicio: `${inicio}:00-04:00`, fin: `${fin}:00-04:00`, motivo: motivo.trim() });
          }
        })} />
      <BotonPrimario titulo="Descartar formulario" variante="secundario" deshabilitado={ocupado} onPress={() => setFormulario(null)} />
    </Tarjeta> : null}
    {accion ? <Tarjeta style={{ gap: 12 }}>
      <Texto variante="subtitulo">{accion.accion} visita #{accion.visita.id}</Texto>
      <CampoTexto etiqueta="Motivo de la acción" value={motivo} multiline maxLength={1000} editable={!ocupado} onChangeText={setMotivo} />
      <BotonPrimario titulo="Confirmar acción de agenda" cargando={ocupado} deshabilitado={motivo.trim().length < 10}
        onPress={() => void ejecutar(() => repo.visita(accion.visita.id, accion.visita.revision, accion.accion, motivo.trim()))} />
      <BotonPrimario titulo="Descartar acción" variante="secundario" deshabilitado={ocupado} onPress={() => setAccion(null)} />
    </Tarjeta> : null}
    {!c.cargando && !c.datos?.visitas.length ? <Texto>No hay visitas en este período.</Texto> : null}
    {c.datos?.visitas.map(v => <Tarjeta key={v.id} style={{ gap: 10 }}>
      <Texto variante="subtitulo">Visita #{v.id} · Orden #{v.orden} · {v.categoria}</Texto>
      <Texto>{v.nombre} · {v.tipo} · {v.estado.replaceAll('_', ' ')}</Texto>
      <Texto>{v.inicio ? `${fechaHoraBolivia(v.inicio)} — ${fechaHoraBolivia(v.fin!)}` : 'Atención inmediata sin horario reservado'}</Texto>
      <Texto>{v.motivo}</Texto>
      {v.atrasada ? <Aviso tono="advertencia">El horario previsto terminó sin iniciar la visita. Solicita revisión de coordinación.</Aviso> : null}
      {v.origen === 'anterior_sin_tiempos' ? <Texto variante="caption">Visita anterior a la agenda; no se inventaron sus tiempos.</Texto> : null}
      <View style={fila}>
        {usuario?.rol === 'tecnico' && v.estado === 'propuesta' ? ['aceptar', 'rechazar'].map(a => <BotonPrimario key={a}
          titulo={`${a === 'aceptar' ? 'Aceptar' : 'Rechazar'} visita #${v.id}`} variante="secundario" deshabilitado={bloqueado}
          onPress={() => { setMotivo(''); setAccion({ visita: v, accion: a }); }} />) : null}
        {usuario?.rol === 'tecnico' && v.estado === 'programada' ? <BotonPrimario titulo={`Iniciar trayecto #${v.id}`} deshabilitado={bloqueado}
          onPress={() => { setMotivo(''); setAccion({ visita: v, accion: 'iniciar' }); }} /> : null}
        {admin && ['propuesta', 'programada'].includes(v.estado) ? <BotonPrimario titulo={`Cancelar reserva #${v.id}`} variante="secundario" deshabilitado={bloqueado}
          onPress={() => { setMotivo(''); setAccion({ visita: v, accion: 'cancelar' }); }} /> : null}
      </View>
    </Tarjeta>)}
    {admin || usuario?.rol === 'tecnico' ? <Tarjeta style={{ gap: 8 }}><Texto variante="subtitulo">Horarios registrados</Texto>
      {!c.datos?.horarios.length ? <Texto>Sin horarios registrados. Las reservas requieren una jornada definida.</Texto> : null}
      {c.datos?.horarios.map(h => <Texto key={`${h.tecnico}-${h.dia}`}>Técnico #{h.tecnico} · día {h.dia} · {h.desde}–{h.hasta}</Texto>)}
    </Tarjeta> : null}
  </View>;
}
const fila = { flexDirection: 'row', flexWrap: 'wrap', gap: 12 } as const;
