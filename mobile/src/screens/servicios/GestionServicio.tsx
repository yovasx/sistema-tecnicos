import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Atencion } from '../../domain/models/GestionLocal';
import { planificacionRepository as repo } from '../../infrastructure/di';
import { useConsulta } from '../useConsulta';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { CampoTexto } from '../../ui/CampoTexto';
import { CampoFecha } from '../../ui/CampoFecha';
import { FiltroAdmin } from '../../ui/admin/FiltroAdmin';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Aviso } from '../../ui/Aviso';
import { Texto } from '../../ui/Texto';
import { Tarjeta } from '../../ui/Tarjeta';
import { fechaHoraBolivia } from '../../ui/formato';
import { Visita } from '../../domain/models/Planificacion';

export function GestionServicio({ atencion: a, modo, onCambio, onEdicion, bloqueado = false }: {
  atencion: Atencion; modo: 'cliente' | 'tecnico' | 'coordinacion'; onCambio: () => void;
  onEdicion: (activa: boolean) => void; bloqueado?: boolean;
}) {
  const c = useConsulta(() => repo.gestion(a.orden), [a.orden, a.revision]);
  const [form, setForm] = useState<'diagnostico' | 'correccion' | 'cierre' | null>(null);
  const [motivo, setMotivo] = useState('');
  const [hallazgo, setHallazgo] = useState('');
  const [recomendacion, setRecomendacion] = useState('');
  const [resultado, setResultado] = useState('reparacion_propuesta');
  const [repuesto, setRepuesto] = useState('');
  const [responsable, setResponsable] = useState('empresa');
  const [fecha, setFecha] = useState('');
  const [cierre, setCierre] = useState('otro_sin_reparacion');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [accionVisita, setAccionVisita] = useState<{ visita: Visita; accion: 'aceptar' | 'iniciar' } | null>(null);
  useCambiosSinGuardar(!!form || !!accionVisita, ocupado);
  useEffect(() => { onEdicion(!!form || !!accionVisita || ocupado); return () => onEdicion(false); }, [form, accionVisita, ocupado, onEdicion]);
  const cerrado = ['finalizado', 'cancelado'].includes(a.estado);
  const visitaActiva = c.datos?.visitas.some(v => v.estado === 'en_atencion');
  async function ejecutar(fn: () => Promise<void>) {
    if (ocupado || bloqueado) return;
    setOcupado(true); setError('');
    try { await fn(); setForm(null); setAccionVisita(null); setMotivo(''); c.actualizar(); onCambio(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos completar la gestión.'); }
    finally { setOcupado(false); }
  }
  const bloqueo = ocupado || bloqueado || !!form || !!accionVisita;
  return <View style={{ gap: 14 }}>
    <Texto variante="subtitulo">Visitas, diagnóstico e informe</Texto>
    {error || c.error ? <Aviso tono="peligro">{error || c.error}</Aviso> : null}
    {c.datos?.resultado.cierre ? <Aviso>Resultado registrado: {c.datos.resultado.cierre.replaceAll('_', ' ')}.</Aviso> : null}
    {c.datos?.resultado.correccionPendiente ? <Aviso tono="advertencia">Corrección autorizada. Reanuda o programa una visita antes de entregar nuevamente.
      La primera entrega y su observación se conservan.</Aviso> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {modo === 'tecnico' && visitaActiva && !a.entregadoEn && !cerrado ? <BotonPrimario titulo="Registrar diagnóstico"
        variante="secundario" deshabilitado={bloqueo} onPress={() => setForm('diagnostico')} /> : null}
      {modo === 'coordinacion' && a.conformidad === 'observado' && !cerrado ? <BotonPrimario titulo="Autorizar corrección del trabajo"
        deshabilitado={bloqueo} onPress={() => setForm('correccion')} /> : null}
      {modo === 'coordinacion' && !cerrado && c.datos && !c.datos.entregas.length ? <BotonPrimario titulo="Cerrar sin reparación con resultado"
        variante="secundario" deshabilitado={bloqueo} onPress={() => setForm('cierre')} /> : null}
      <BotonPrimario titulo={cerrado ? 'Emitir informe final' : 'Emitir informe provisional'} variante="secundario"
        deshabilitado={bloqueo} onPress={() => void ejecutar(() => repo.emitir(a.orden))} />
    </View>
    {form ? <Tarjeta style={{ gap: 12 }}>
      <Texto variante="subtitulo">{form === 'diagnostico' ? 'Diagnóstico técnico' : form === 'correccion' ? 'Corrección autorizada, sin cargos automáticos' : 'Resultado sin reparación'}</Texto>
      {form === 'diagnostico' ? <>
        <CampoTexto etiqueta="Hallazgo técnico (20–2000 caracteres)" value={hallazgo} multiline maxLength={2000} editable={!ocupado} onChangeText={setHallazgo} />
        <FiltroAdmin etiqueta="Resultado del diagnóstico" valor={resultado} deshabilitado={ocupado} onChange={setResultado}
          opciones={[['reparacion_propuesta', 'Reparación propuesta'], ['sin_falla', 'Sin falla reproducible'], ['no_reparable', 'No reparable'],
            ['falta_repuesto', 'Falta repuesto'], ['otra_especialidad', 'Requiere otra especialidad']]} />
        <CampoTexto etiqueta="Recomendación (10–2000 caracteres)" value={recomendacion} multiline maxLength={2000} editable={!ocupado} onChangeText={setRecomendacion} />
        <CampoTexto etiqueta="Repuesto necesario (opcional)" value={repuesto} maxLength={500} editable={!ocupado} onChangeText={setRepuesto} />
        {repuesto.trim() ? <>
          <FiltroAdmin etiqueta="Quién lo consigue" valor={responsable} deshabilitado={ocupado} onChange={setResponsable} opciones={[['empresa', 'Empresa prestadora'], ['cliente', 'Cliente']]} />
          <CampoFecha etiqueta="Fecha estimada de repuesto (opcional)" value={fecha} onChange={setFecha} deshabilitado={ocupado} />
        </> : null}
      </> : <>
        {form === 'cierre' ? <FiltroAdmin etiqueta="Resultado de cierre" valor={cierre} deshabilitado={ocupado} onChange={setCierre}
          opciones={[['cancelacion_previa', 'Cancelación antes de atender'], ['cliente_ausente', 'Cliente ausente'], ['presupuesto_rechazado', 'Presupuesto rechazado'],
            ['no_reparable', 'Equipo no reparable'], ['sin_falla', 'Sin falla reproducible'], ['otro_sin_reparacion', 'Otra causa sin reparación']]} /> : null}
        <CampoTexto etiqueta="Motivo de coordinación" value={motivo} multiline maxLength={1000} editable={!ocupado} onChangeText={setMotivo} />
      </>}
      <BotonPrimario titulo="Confirmar registro" cargando={ocupado} deshabilitado={form === 'diagnostico'
        ? hallazgo.trim().length < 20 || recomendacion.trim().length < 10 : motivo.trim().length < 10}
        onPress={() => void ejecutar(async () => {
          if (form === 'diagnostico') await repo.diagnostico(a.orden, { revision: a.revision, hallazgo: hallazgo.trim(), resultado,
            recomendacion: recomendacion.trim(), repuesto: repuesto.trim() || undefined, responsable: repuesto.trim() ? responsable : undefined, fechaRepuesto: fecha || undefined });
          else if (form === 'correccion') await repo.correccion(a.orden, a.revision, motivo.trim());
          else await repo.cierre(a.orden, a.revision, cierre, motivo.trim());
        })} />
      <BotonPrimario titulo="Descartar registro" variante="secundario" deshabilitado={ocupado} onPress={() => setForm(null)} />
    </Tarjeta> : null}
    {accionVisita ? <Tarjeta style={{ gap: 12 }}>
      <Texto variante="subtitulo">{accionVisita.accion === 'iniciar' ? 'Iniciar trayecto de la visita' : 'Confirmar reserva de visita'}</Texto>
      <Aviso>{accionVisita.accion === 'iniciar'
        ? 'Se iniciará el viaje si tu agenda lo permite. Después debes autorizar el GPS para compartir tu avance; no se activa automáticamente.'
        : 'Aceptar reserva el horario y te asigna como responsable. No inicia un viaje ni comparte tu GPS.'}</Aviso>
      <CampoTexto etiqueta="Motivo de la acción de visita" value={motivo} multiline maxLength={1000} editable={!ocupado} onChangeText={setMotivo} />
      <BotonPrimario titulo="Confirmar acción de visita" cargando={ocupado} deshabilitado={motivo.trim().length < 10}
        onPress={() => void ejecutar(() => repo.visita(accionVisita.visita.id, accionVisita.visita.revision, accionVisita.accion, motivo.trim()))} />
      <BotonPrimario titulo="Cancelar acción de visita" variante="secundario" deshabilitado={ocupado} onPress={() => setAccionVisita(null)} />
    </Tarjeta> : null}
    {c.datos?.visitas.map(v => <View key={v.id} style={{ gap: 8 }}>
      <Texto variante="cuerpoFuerte">Visita #{v.id} · {v.tipo} · {v.estado.replaceAll('_', ' ')}</Texto>
      {modo === 'tecnico' && !cerrado && ['propuesta', 'programada'].includes(v.estado) ? <BotonPrimario
        titulo={v.estado === 'programada' ? `Iniciar trayecto de visita ${v.id}` : `Aceptar reserva de visita ${v.id}`}
        variante="secundario" deshabilitado={bloqueo} onPress={() => {
          setMotivo(''); setAccionVisita({ visita: v, accion: v.estado === 'programada' ? 'iniciar' : 'aceptar' });
        }} /> : null}
      <Texto variante="caption">{v.inicio ? fechaHoraBolivia(v.inicio) : 'Sin horario reservado'} · {v.resultado ?? 'Sin resultado de visita todavía'}</Texto>
    </View>)}
    {c.datos?.diagnosticos.map(d => <Tarjeta key={d.id} style={{ gap: 6 }}>
      <Texto variante="cuerpoFuerte">Diagnóstico · {d.resultado.replaceAll('_', ' ')}</Texto>
      <Texto>{d.hallazgo}</Texto><Texto>{d.recomendacion}</Texto>
      {d.repuesto ? <Texto>Repuesto: {d.repuesto} · responsable: {d.responsable} · fecha: {d.fechaRepuesto ?? 'Sin confirmar'}</Texto> : null}
      <Texto variante="caption">{fechaHoraBolivia(d.creadoEn)}</Texto>
    </Tarjeta>)}
    {c.datos?.entregas.map(e => <Tarjeta key={e.id} style={{ gap: 8 }}>
      <Texto variante="cuerpoFuerte">Entrega versión {e.version} · {e.conformidad.replaceAll('_', ' ')}</Texto>
      <Texto>{e.trabajo}</Texto>{e.respuesta ? <Texto>Respuesta: {e.respuesta}</Texto> : null}
      <Texto variante="caption">{fechaHoraBolivia(e.entregadoEn)}</Texto>
      {e.evidenciaDisponible ? <BotonPrimario titulo={`Descargar evidencia de entrega ${e.version}`} variante="secundario"
        deshabilitado={bloqueo} onPress={() => void ejecutar(() => repo.descargarEntrega(a.orden, e.id))} /> : null}
    </Tarjeta>)}
    {c.datos?.informes.map(i => <BotonPrimario key={i.id} titulo={`Descargar informe ${i.version} · ${i.definitivo ? 'Final' : 'Provisional'}`}
      variante="secundario" deshabilitado={bloqueo} onPress={() => void ejecutar(() => repo.descargarInforme(a.orden, i.id))} />)}
    <Texto variante="caption">El informe HTML puede abrirse e imprimirse o guardarse como PDF desde el navegador.
      No es factura fiscal ni comprobante de pago. No contiene firma digital.</Texto>
    {modo === 'coordinacion' && c.datos?.asignaciones?.length ? <Tarjeta style={{ gap: 8 }}>
      <Texto variante="subtitulo">Despacho registrado</Texto>
      {c.datos.asignaciones.map(x => <Texto key={`${x.intento}-${x.tecnico}`}>Intento {x.intento} · técnico #{x.tecnico} · {x.estado}
        {' · '}{fechaHoraBolivia(x.enviada)} · origen: {String(x.criterios.origen ?? 'No registrado')}
        {' · '}reputación al enviar: {String(x.criterios.indice_reputacion ?? 'No registrada')}</Texto>)}
    </Tarjeta> : null}
  </View>;
}
