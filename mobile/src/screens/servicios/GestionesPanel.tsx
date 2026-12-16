import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Gestion, NuevaGestion, TipoGestion, tiposGestion } from '../../domain/models/Gestiones';
import { gestionesRepository as repo } from '../../infrastructure/di';
import { ErrorApi } from '../../infrastructure/http/errores';
import { useConsulta } from '../useConsulta';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { CampoTexto } from '../../ui/CampoTexto';
import { FiltroAdmin } from '../../ui/admin/FiltroAdmin';
import { Aviso } from '../../ui/Aviso';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { fechaHoraBolivia } from '../../ui/formato';
import { useNavegacionAdmin } from '../../navigation/NavegacionAdmin';

const estados: Record<string, string> = {
  pendiente: 'Pendiente', en_revision: 'En revisión', resuelta: 'Resuelta', rechazada: 'Rechazada',
};

/** Petición y respuesta explícitas; no cambia cuentas, estrellas ni responsables. */
export function GestionesPanel({ orden, tipos = [], administracion = false, onEdicion, bloqueado = false }: {
  orden?: number; tipos?: TipoGestion[]; administracion?: boolean;
  onEdicion?: (activa: boolean) => void; bloqueado?: boolean;
}) {
  const navegar = useNavegacionAdmin();
  const [pagina, setPagina] = useState(0);
  const c = useConsulta(() => repo.listar(pagina, administracion, orden), [pagina, administracion, orden]);
  const [formulario, setFormulario] = useState(false);
  const [tipo, setTipo] = useState<TipoGestion>(tipos[0] ?? 'ayuda');
  const [motivo, setMotivo] = useState('');
  const [seleccion, setSeleccion] = useState<Gestion | null>(null);
  const [estado, setEstado] = useState('en_revision');
  const [respuesta, setRespuesta] = useState('');
  const [vinculada, setVinculada] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [incierto, setIncierto] = useState(false);
  const [conflicto, setConflicto] = useState(false);
  const intento = useRef<NuevaGestion | null>(null);
  const bloqueo = useRef(false);
  const editando = formulario || !!seleccion;
  useCambiosSinGuardar(editando, ocupado);
  useEffect(() => {
    onEdicion?.(editando || ocupado);
    return () => onEdicion?.(false);
  }, [editando, ocupado, onEdicion]);
  async function crear() {
    if (bloqueo.current || bloqueado || motivo.trim().length < 10) return;
    bloqueo.current = true; setOcupado(true); setError(''); setMensaje('');
    intento.current ??= { clave: Crypto.randomUUID(), tipo, orden, motivo: motivo.trim() };
    try {
      const r = await repo.crear(intento.current);
      setMensaje(`Gestión #${r.id} registrada. Puedes consultar aquí la respuesta de coordinación.`);
      setFormulario(false); setMotivo(''); setIncierto(false); intento.current = null; c.actualizar();
    } catch (e) {
      const desconocido = !(e instanceof ErrorApi) || !e.estado || e.estado >= 500;
      setIncierto(desconocido);
      if (!desconocido) intento.current = null;
      setError(e instanceof Error ? e.message : 'No pudimos registrar la gestión.');
    } finally { bloqueo.current = false; setOcupado(false); }
  }
  async function responder() {
    if (!seleccion || bloqueo.current || respuesta.trim().length < 10 || conflicto) return;
    bloqueo.current = true; setOcupado(true); setError('');
    try {
      await repo.responder(seleccion.id, seleccion.revision, estado, respuesta.trim(), vinculada ? Number(vinculada) : undefined);
      setSeleccion(null); setRespuesta(''); setVinculada(''); setMensaje('Respuesta registrada y notificada a la cuenta solicitante.'); c.actualizar();
    } catch (e) {
      setConflicto(e instanceof ErrorApi && (e.estado === 409 || !e.estado || e.estado >= 500));
      setError(e instanceof Error ? e.message : 'No pudimos responder.');
    } finally { bloqueo.current = false; setOcupado(false); }
  }
  return <View style={{ gap: 12 }}>
    <Texto variante="subtitulo">{administracion ? 'Cola de gestiones' : 'Ayuda y seguimiento de gestiones'}</Texto>
    <Texto variante="caption">Las respuestas se conservan dentro de Fixly. Una gestión no cambia automáticamente datos,
      responsable, cotización ni calificación. Tampoco concede garantía o reembolso.</Texto>
    {error || c.error ? <Aviso tono="peligro">{error || c.error}</Aviso> : null}
    {mensaje ? <Aviso tono="exito">{mensaje}</Aviso> : null}
    <BotonPrimario titulo="Actualizar gestiones" variante="secundario" deshabilitado={editando || ocupado || bloqueado} onPress={c.actualizar} />
    {!editando && tipos.length ? <BotonPrimario titulo="Nueva gestión" deshabilitado={bloqueado || ocupado}
      onPress={() => { setTipo(tipos[0]); setFormulario(true); setError(''); setMensaje(''); }} /> : null}
    {formulario ? <Tarjeta style={{ gap: 12 }}>
      <FiltroAdmin etiqueta="Tipo de gestión" valor={tipo} deshabilitado={ocupado || incierto} onChange={v => setTipo(v as TipoGestion)}
        opciones={tipos.map(t => [t, tiposGestion[t]])} />
      {tipo === 'contacto' ? <Aviso>Indica el canal usado, cuándo intentaste contactar y si hubo respuesta. No afirmes un contacto que no realizaste.</Aviso> : null}
      {tipo === 'repuesto' ? <Aviso>Indica el repuesto, quién lo consigue y la fecha estimada o por qué no está confirmada. Esto no crea una reserva.</Aviso> : null}
      {tipo === 'identidad' ? <Aviso>Describe el dato incorrecto y la corrección solicitada. No adjuntes CI ni documentos en este texto;
        coordinación debe indicarte el procedimiento documental. La identidad aprobada no se desbloquea.</Aviso> : null}
      {tipo === 'relevo' ? <Aviso>Indica por qué no puedes continuar. No se asignará otra persona automáticamente.
        Coordina la pausa o resolución antes de preparar otra solicitud.</Aviso> : null}
      <CampoTexto etiqueta="Motivo y detalle de la gestión" value={motivo} onChangeText={setMotivo} multiline
        maxLength={2000} editable={!ocupado && !incierto} />
      {incierto ? <Aviso tono="advertencia">El resultado es incierto. Reintenta el mismo envío: su clave evita crear dos gestiones.</Aviso> : null}
      <BotonPrimario titulo={incierto ? 'Comprobar mediante el mismo envío' : 'Enviar gestión a coordinación'} cargando={ocupado}
        deshabilitado={motivo.trim().length < 10 || bloqueado} onPress={() => void crear()} />
      <BotonPrimario titulo="Cancelar nueva gestión" variante="secundario" deshabilitado={ocupado || incierto}
        onPress={() => { setFormulario(false); setMotivo(''); intento.current = null; }} />
    </Tarjeta> : null}
    {seleccion ? <Tarjeta style={{ gap: 12 }}>
      <Texto variante="cuerpoFuerte">Responder gestión #{seleccion.id}</Texto>
      <Texto>{seleccion.motivo}</Texto>
      <FiltroAdmin etiqueta="Resultado de la gestión" valor={estado} onChange={setEstado} deshabilitado={ocupado || conflicto}
        opciones={[['en_revision','En revisión'],['resuelta','Resuelta'],['rechazada','Rechazada']]} />
      <CampoTexto etiqueta="Respuesta de coordinación" value={respuesta} onChangeText={setRespuesta} multiline maxLength={2000} editable={!ocupado && !conflicto} />
      {['relevo','reincidencia'].includes(seleccion.tipo) ? <CampoTexto etiqueta="Nueva orden vinculada (opcional)" value={vinculada}
        onChangeText={v => setVinculada(v.replace(/\D/g,''))} maxLength={12} editable={!ocupado && !conflicto} /> : null}
      <Aviso>Registra lo realmente resuelto. Esta respuesta no ejecuta cambios de cuenta ni de orden.
        Si vinculas otra orden debe ser del mismo cliente y la anterior debe estar cerrada.</Aviso>
      {conflicto ? <Aviso tono="advertencia">Conservamos tu respuesta. Vuelve al listado y actualiza para comprobar el resultado antes de reenviar.</Aviso> : null}
      <BotonPrimario titulo="Guardar respuesta de gestión" cargando={ocupado} deshabilitado={respuesta.trim().length < 10 || conflicto}
        onPress={() => void responder()} />
      <BotonPrimario titulo="Volver al listado de gestiones" variante="secundario" deshabilitado={ocupado}
        onPress={() => { setSeleccion(null); setConflicto(false); setRespuesta(''); setVinculada(''); c.actualizar(); }} />
    </Tarjeta> : null}
    {c.cargando ? <ActivityIndicator /> : !c.datos?.total && !c.error ? <Texto>No hay gestiones registradas.</Texto> : null}
    {!editando ? c.datos?.elementos.map(g => <Tarjeta key={g.id} style={{ gap: 8 }}>
      <Texto variante="cuerpoFuerte">Gestión #{g.id} · {tiposGestion[g.tipo]} · {estados[g.estado]}</Texto>
      {administracion ? <Texto>Solicitante: {g.solicitante}</Texto> : null}
      {administracion ? <BotonPrimario titulo={g.tipo === 'identidad' ? 'Abrir ficha técnica solicitante' : 'Abrir cuenta solicitante'}
        variante="secundario" deshabilitado={ocupado || bloqueado} onPress={() => navegar({
          seccion: g.tipo === 'identidad' ? 'tecnicos' : 'usuarios', usuario: g.usuario,
        })} /> : null}
      {g.orden ? <Texto>Servicio #{g.orden}</Texto> : null}
      <Texto>{g.motivo}</Texto><Texto variante="caption">{fechaHoraBolivia(g.creadaEn)}</Texto>
      {g.eventos.slice(1).map((e,i) => <View key={i} style={{ gap: 4 }}>
        <Texto>{estados[e.estado]}: {e.respuesta}</Texto>
        <Texto variante="caption">{fechaHoraBolivia(e.creadoEn)}{e.ordenVinculada ? ` · Nueva orden #${e.ordenVinculada}` : ''}</Texto>
      </View>)}
      {administracion && ['pendiente','en_revision'].includes(g.estado) ? <BotonPrimario titulo={`Responder gestión ${g.id}`}
        deshabilitado={ocupado || bloqueado} onPress={() => { setSeleccion(g); setEstado('en_revision'); setRespuesta(''); setError(''); setConflicto(false); }} /> : null}
    </Tarjeta>) : null}
    {!editando && c.datos ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      <BotonPrimario titulo="Gestiones anteriores" variante="secundario" deshabilitado={pagina===0 || c.cargando || bloqueado} onPress={() => setPagina(p => p-1)} />
      <Texto>Página {pagina+1} · {c.datos.total} gestiones</Texto>
      <BotonPrimario titulo="Gestiones siguientes" variante="secundario" deshabilitado={(pagina+1)*20>=c.datos.total || c.cargando || bloqueado} onPress={() => setPagina(p => p+1)} />
    </View> : null}
  </View>;
}
