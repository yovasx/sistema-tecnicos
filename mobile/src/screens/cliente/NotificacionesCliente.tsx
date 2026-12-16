import { useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { operacionRepository } from '../../infrastructure/di';
import { MarcoContenido } from '../../ui/MarcoContenido';
import { Encabezado } from '../../ui/Encabezado';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { fechaHoraBolivia } from '../../ui/formato';
import { useConsulta } from '../useConsulta';
import { useActualizacionVisible } from '../useActualizacionVisible';
import { BandejaConversaciones } from '../servicios/BandejaConversaciones';
import { useNotificaciones } from '../../session/NotificacionesProvider';
import { useSesion } from '../../session/SesionProvider';
import { ServicioTecnicoDetalle } from '../tecnico/ServicioTecnicoDetalle';
import { MisServicios } from './MisServicios';

/** Bandeja real de la cuenta; no aparenta tener push ni correo operativo. */
export function NotificacionesCliente() {
  const { usuario } = useSesion();
  const resumen = useNotificaciones();
  const [orden, setOrden] = useState<number | null>(null);
  const [confirmarTodas, setConfirmarTodas] = useState<number | null>(null);
  const [interaccion, setInteraccion] = useState(false);
  const [pagina, setPagina] = useState(0);
  const consulta = useConsulta(() => operacionRepository.notificaciones(pagina), [pagina]);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const bloqueo = useRef(false);
  useActualizacionVisible(consulta.actualizar, ocupado || consulta.cargando, 5000);
  async function leer(id: number) {
    if (bloqueo.current) return;
    bloqueo.current = true; setOcupado(true); setError('');
    try { await operacionRepository.leer(id); consulta.actualizar(); resumen.actualizar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos marcar la notificación.'); }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  async function leerTodas() {
    if (bloqueo.current || !confirmarTodas) return;
    bloqueo.current = true; setOcupado(true); setError('');
    const hasta = confirmarTodas;
    try {
      await operacionRepository.leerNotificacionesHasta(hasta);
      setConfirmarTodas(null); consulta.actualizar(); resumen.actualizar();
    } catch (e) { setError(e instanceof Error ? e.message : 'No pudimos actualizar las notificaciones.'); }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  if (orden !== null) return <View style={{ flex: 1, gap: 12 }}>
    <BotonPrimario titulo="Volver a notificaciones" variante="secundario" deshabilitado={interaccion} onPress={() => setOrden(null)} />
    {usuario?.rol === 'tecnico' ? <ServicioTecnicoDetalle id={orden} onVolver={() => setOrden(null)} onInteraccion={setInteraccion} />
      : <MisServicios key={orden} ordenInicial={orden} onInteraccion={setInteraccion} />}
  </View>;
  return <MarcoContenido>
    <Encabezado titulo="Notificaciones" subtitulo="Conversaciones y novedades de tus servicios dentro de Fixly." />
    <BandejaConversaciones />
    <Texto variante="subtitulo">Novedades del servicio</Texto>
    <Texto variante="caption">Esta bandeja no activa notificaciones push ni mensajes por correo.</Texto>
    <Texto>{resumen.pendientes} notificaciones pendientes de lectura</Texto>
    {resumen.pendientes > 0 ? <BotonPrimario titulo="Marcar todas como leídas" variante="secundario"
      deshabilitado={ocupado} onPress={() => setConfirmarTodas(resumen.ultima)} /> : null}
    {confirmarTodas ? <View style={{ gap: 8 }}><Aviso>Se marcarán los avisos recibidos hasta esta consulta. Los posteriores quedarán pendientes.</Aviso>
      <BotonPrimario titulo="Confirmar lectura de todas" cargando={ocupado} onPress={() => void leerTodas()} />
      <BotonPrimario titulo="Cancelar lectura de todas" variante="secundario" deshabilitado={ocupado} onPress={() => setConfirmarTodas(null)} />
    </View> : null}
    {consulta.error || error ? <Aviso tono="peligro">{consulta.error || error}</Aviso> : null}
    <BotonPrimario titulo="Actualizar notificaciones" variante="secundario" deshabilitado={ocupado || consulta.cargando} onPress={consulta.actualizar} />
    {consulta.cargando ? <ActivityIndicator /> : !consulta.datos?.elementos.length && !consulta.error ? <Tarjeta><Texto>No tienes notificaciones registradas.</Texto></Tarjeta> : null}
    {!consulta.cargando ? consulta.datos?.elementos.map(n => <Tarjeta key={n.id} style={{ gap: 10 }}>
      <Texto variante="cuerpoFuerte">{n.leido ? 'Leída' : 'Nueva'}{n.orden ? ` · Servicio #${n.orden}` : ''}</Texto>
      <Texto>{n.mensaje}</Texto><Texto variante="caption">{fechaHoraBolivia(n.enviadoEn)}</Texto>
      {n.orden ? <BotonPrimario titulo={`Abrir servicio ${n.orden}`} variante="secundario" deshabilitado={ocupado}
        onPress={() => setOrden(n.orden)} /> : null}
      {!n.leido ? <BotonPrimario titulo="Marcar como leída" variante="secundario" deshabilitado={ocupado} onPress={() => void leer(n.id)} /> : null}
    </Tarjeta>) : null}
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <BotonPrimario titulo="Anterior" variante="secundario" deshabilitado={pagina === 0 || consulta.cargando || ocupado} onPress={() => setPagina(p => p - 1)} />
      <BotonPrimario titulo="Siguiente" variante="secundario" deshabilitado={!consulta.datos || (pagina + 1) * 20 >= consulta.datos.total || consulta.cargando || ocupado}
        onPress={() => setPagina(p => p + 1)} />
    </View>
  </MarcoContenido>;
}
