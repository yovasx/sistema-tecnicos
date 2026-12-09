import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { operacionRepository as repo } from '../../infrastructure/di';
import { ErrorApi } from '../../infrastructure/http/errores';
import { useConsulta } from '../useConsulta';
import { useActualizacionVisible } from '../useActualizacionVisible';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { CampoTexto } from '../../ui/CampoTexto';
import { fechaHoraBolivia } from '../../ui/formato';
import { colores } from '../../theme/tokens';

/** Chat independiente del mapa, del GPS y de la cotización. Borrador solo en memoria. */
export function ConversacionServicio({ orden, onEdicion }: {
  orden: number; onEdicion: (v: boolean) => void;
}) {
  const [antes, setAntes] = useState(0);
  const c = useConsulta(() => repo.mensajes(orden, antes), [orden, antes]);
  const [contenido, setContenido] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [incierto, setIncierto] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [descartar, setDescartar] = useState(false);
  const intento = useRef<{ clave: string; contenido: string } | null>(null);
  const bloqueo = useRef(false);
  useCambiosSinGuardar(!!contenido || incierto, ocupado);
  useEffect(() => {
    onEdicion(!!contenido || ocupado || incierto);
    return () => onEdicion(false);
  }, [contenido, ocupado, incierto, onEdicion]);
  useActualizacionVisible(c.actualizar, c.cargando || ocupado || antes !== 0, 3000);

  async function enviar() {
    if (bloqueo.current || !contenido.trim()) return;
    bloqueo.current = true; setOcupado(true); setError(''); setAviso('');
    try {
      intento.current ??= { clave: Crypto.randomUUID(), contenido: contenido.trim() };
      await repo.enviar(orden, intento.current.clave, intento.current.contenido);
      intento.current = null; setContenido(''); setIncierto(false); setDescartar(false);
      setAviso('Mensaje enviado a Fixly.'); setAntes(0); c.actualizar();
    } catch (e) {
      const dudoso = !(e instanceof ErrorApi) || !e.estado || e.estado >= 500;
      setIncierto(dudoso);
      // Un rechazo confirmado permite corregir el texto con una clave nueva.
      if (!dudoso) intento.current = null;
      setError(e instanceof Error ? e.message : 'No pudimos enviar el mensaje.');
    } finally { bloqueo.current = false; setOcupado(false); }
  }
  async function leer() {
    const ultimo = c.datos?.mensajes.at(-1);
    if (!ultimo || bloqueo.current) return;
    bloqueo.current = true; setOcupado(true); setError('');
    try { await repo.leerMensajes(orden, ultimo.id); c.actualizar(); setAviso('Conversación marcada como leída hasta este mensaje.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos confirmar la lectura.'); }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  const recibidosPendientes = c.datos?.mensajes.some(m => !m.propio && m.tipo !== 'sistema' && !m.leidoEn);
  return <View style={{ gap: 12 }}>
    <Texto variante="subtitulo">Chat del servicio #{orden}</Texto>
    {c.datos ? <Texto variante="cuerpoFuerte">{c.datos.participante || 'Participante del servicio'}</Texto> : null}
    <Texto variante="caption">Conversación privada dentro de Fixly, sin correos. Los mensajes recientes se consultan cada 3 segundos mientras esta pantalla esté visible.</Texto>
    {c.error || error ? <Aviso tono="advertencia">{error || c.error} Puedes reintentar sin perder tu borrador.</Aviso> : null}
    {aviso ? <Texto accessibilityLiveRegion="polite" color={colores.exito}>{aviso}</Texto> : null}
    {c.cargando && !c.datos ? <ActivityIndicator /> : null}
    {!c.cargando && c.datos && !c.datos.mensajes.length ? <Aviso>No hay mensajes todavía. Escribe para coordinar la atención.</Aviso> : null}
    {antes ? <Aviso>Estás viendo mensajes anteriores. Vuelve a los recientes para recibir novedades automáticamente.</Aviso> : null}
    {c.datos?.hayAnteriores ? <BotonPrimario titulo="Ver mensajes anteriores" variante="secundario"
      deshabilitado={ocupado || c.cargando} onPress={() => setAntes(c.datos!.mensajes[0].id)} /> : null}
    <View style={{ gap: 10 }}>
      {c.datos?.mensajes.map(m => <View key={m.id} style={{
        alignSelf: m.tipo === 'sistema' ? 'stretch' : m.propio ? 'flex-end' : 'flex-start',
        maxWidth: m.tipo === 'sistema' ? '100%' : '92%', borderRadius: 14, padding: 14, gap: 4,
        backgroundColor: m.tipo === 'sistema' ? colores.fondo : m.propio ? colores.marcaSuave : colores.superficie,
        borderWidth: 1, borderColor: colores.linea,
      }}>
        <Texto variante="etiqueta">{m.tipo === 'sistema' ? 'Actualización del servicio' : m.propio ? 'Tú' : c.datos!.participante}</Texto>
        <Texto selectable>{m.contenido}</Texto>
        <Texto variante="caption">{fechaHoraBolivia(m.enviadoEn)}{m.propio ? ` · ${m.leidoEn ? 'Leído' : 'Enviado'}` : ''}</Texto>
        {m.contieneContacto ? <Texto variante="caption">Comparte solo los datos personales necesarios para esta atención.</Texto> : null}
      </View>)}
    </View>
    <View style={{ gap: 8 }}>
      <BotonPrimario titulo={antes ? 'Volver a mensajes recientes' : 'Actualizar conversación'} variante="secundario"
        deshabilitado={ocupado || c.cargando} onPress={() => { setAntes(0); c.actualizar(); }} />
      {recibidosPendientes ? <BotonPrimario titulo="Marcar conversación como leída hasta aquí" variante="secundario"
        deshabilitado={ocupado || c.cargando} onPress={() => void leer()} /> : null}
    </View>
    {c.datos?.abierta || contenido ? <>
      <CampoTexto etiqueta="Mensaje" placeholder="Coordina la atención con el otro participante…"
        value={contenido} multiline maxLength={2000} editable={!ocupado && !incierto && !!c.datos?.abierta}
        onChangeText={v => { setContenido(v); setAviso(''); setDescartar(false); }} />
      <Texto variante="caption">{contenido.length}/2000 caracteres</Texto>
      {incierto ? <Aviso tono="advertencia">No se confirmó el envío. Reintenta el mismo mensaje: si Fixly ya lo recibió, no se duplicará.</Aviso> : null}
      {!c.datos?.abierta ? <Aviso>La conversación está cerrada. Conservamos tu borrador, pero no se puede enviar.</Aviso> : null}
      <BotonPrimario titulo={incierto ? 'Reintentar mensaje' : 'Enviar mensaje'} cargando={ocupado}
        deshabilitado={!contenido.trim() || (!c.datos?.abierta && !incierto)} onPress={() => void enviar()} />
      {contenido && !incierto ? <BotonPrimario titulo={descartar ? 'Confirmar descarte del mensaje' : 'Descartar borrador del mensaje'}
        variante="secundario" deshabilitado={ocupado} onPress={() => {
          if (!descartar) { setDescartar(true); return; }
          setContenido(''); setDescartar(false); intento.current = null;
        }} /> : null}
    </> : c.datos ? <Aviso>La conversación está cerrada. Puedes consultar su historial.</Aviso> : null}
  </View>;
}
