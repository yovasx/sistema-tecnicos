import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { hogarRepository } from '../../infrastructure/di';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { CampoTexto } from '../../ui/CampoTexto';
import { Aviso } from '../../ui/Aviso';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { Estrellas } from '../../ui/Estrellas';
import { ErrorApi } from '../../infrastructure/http/errores';

export function CalificarServicio({ orden, actual, onGuardada, tecnico = false, bloqueado = false, onEdicion }: {
  orden: number; actual: number | null; onGuardada: () => void; tecnico?: boolean; bloqueado?: boolean; onEdicion?: (activa: boolean) => void;
}) {
  const [puntaje, setPuntaje] = useState(0);
  const [comentario, setComentario] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [guardada, setGuardada] = useState<number | null>(null);
  const [incierto, setIncierto] = useState(false);
  const [descartar, setDescartar] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState('');
  const bloqueo = useRef(false);
  useCambiosSinGuardar(guardada == null && actual == null && (!!puntaje || !!comentario || incierto), ocupado);
  useEffect(() => {
    onEdicion?.(ocupado || guardada == null && actual == null && (!!puntaje || !!comentario || incierto));
    return () => onEdicion?.(false);
  }, [guardada, actual, puntaje, comentario, incierto, ocupado, onEdicion]);
  async function comprobar() {
    if (bloqueo.current) return;
    bloqueo.current = true; setOcupado(true); setError('');
    try {
      const e = await hogarRepository.estadoCalificacion(orden);
      if (e.puntaje != null) { setGuardada(e.puntaje); setIncierto(false); onGuardada(); }
      else if (e.permitida) { setIncierto(false); setError('No hay una valoración guardada. Puedes revisar el borrador y confirmar de nuevo.'); }
      else { setError('Esta orden no admite una calificación. Actualiza el servicio para revisar su estado.'); }
    } catch (e) { setError(e instanceof Error ? e.message : 'No pudimos comprobar si se guardó la calificación.'); }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  async function guardar() {
    if (bloqueo.current || !puntaje || incierto || bloqueado || actual != null || guardada != null) return;
    if (!confirmando) { setConfirmando(true); return; }
    bloqueo.current = true; setOcupado(true); setError('');
    try { await hogarRepository.calificar(orden, puntaje, comentario.trim(), tecnico); setGuardada(puntaje); onGuardada(); }
    catch (e) {
      // Una respuesta perdida no autoriza una segunda valoración distinta.
      setIncierto(!(e instanceof ErrorApi) || !e.estado || e.estado >= 500 || e.estado === 409);
      setError(e instanceof Error ? e.message : 'No pudimos guardar tu valoración.');
    }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  return <Tarjeta style={{ gap: 12 }}>
    <Texto variante="subtitulo">{tecnico ? 'Tu valoración del cliente' : 'Tu valoración del servicio'}</Texto>
    {actual != null || guardada != null ? <>
      <Estrellas valor={actual ?? guardada!} />
      <Texto>Calificación registrada: {actual ?? guardada} / 5.</Texto>
      <Texto variante="caption">Tu valoración se conserva en Calificaciones → Emitidas dentro de Mi cuenta.</Texto>
    </> : <>
      <Texto>{tecnico ? '¿Cómo fue la coordinación con el cliente?' : '¿Cómo fue la atención del técnico?'}</Texto>
      <Texto variante="caption">Selecciona de 1 a 5 estrellas. Solo puedes calificar una vez por servicio finalizado; no se modifica después de confirmar.</Texto>
      <Estrellas valor={puntaje} onChange={n => { setPuntaje(n); setDescartar(false); setConfirmando(false); }} bloqueado={ocupado || bloqueado || incierto} />
      <Texto accessibilityLiveRegion="polite">{puntaje ? `${puntaje} / 5 · ${['', 'Muy mala', 'Mala', 'Regular', 'Buena', 'Excelente'][puntaje]}` : 'Aún no elegiste una puntuación.'}</Texto>
      <CampoTexto etiqueta="Comentario (opcional)" value={comentario} onChangeText={v => { setComentario(v); setConfirmando(false); }}
        multiline maxLength={1000} editable={!ocupado && !bloqueado && !incierto} />
      <Texto variante="caption">{comentario.length}/1000 caracteres</Texto>
      <Texto variante="caption">Evita teléfonos, direcciones y datos personales. El comentario no se publica como reseña pública.</Texto>
      {error ? <Aviso tono="peligro">{error}</Aviso> : null}
      {incierto ? <>
        <Aviso tono="advertencia">Antes de volver a enviar, comprueba si Fixly ya guardó tu valoración. Conservamos el borrador sin permitir cambios.</Aviso>
        <BotonPrimario titulo="Comprobar si se guardó mi valoración" cargando={ocupado} onPress={() => void comprobar()} />
      </> : <>
        {confirmando ? <Aviso tono="advertencia" titulo="Revisa antes de enviar">
          Guardarás {puntaje} de 5 estrellas para {tecnico ? 'el cliente de este servicio' : 'el técnico asignado a este servicio'}.
          {comentario.trim() ? ` Comentario: ${comentario.trim()}.` : ' Sin comentario.'}
          {' '}La valoración es privada y no se edita después.
        </Aviso> : null}
        <BotonPrimario titulo={confirmando ? 'Enviar valoración definitiva' : 'Confirmar valoración'} cargando={ocupado} deshabilitado={!puntaje || bloqueado} onPress={() => void guardar()} />
        {puntaje || comentario ? <BotonPrimario titulo={descartar ? 'Confirmar descarte de valoración' : 'Descartar valoración sin enviar'}
          variante="secundario" deshabilitado={ocupado || bloqueado} onPress={() => {
            if (!descartar) { setDescartar(true); return; }
            setPuntaje(0); setComentario(''); setDescartar(false); setConfirmando(false); setError('');
          }} /> : null}
      </>}
    </>}
  </Tarjeta>;
}
