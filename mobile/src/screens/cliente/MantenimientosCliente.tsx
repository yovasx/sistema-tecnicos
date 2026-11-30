import { useState } from 'react';
import { View } from 'react-native';
import { planificacionRepository as repo } from '../../infrastructure/di';
import { Mantenimiento } from '../../domain/models/Planificacion';
import { useSolicitudServicio } from '../../session/SolicitudServicioProvider';
import { useConsulta } from '../useConsulta';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { Aviso } from '../../ui/Aviso';
import { Texto } from '../../ui/Texto';
import { CampoTexto } from '../../ui/CampoTexto';
import { CampoFecha } from '../../ui/CampoFecha';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { FiltroAdmin } from '../../ui/admin/FiltroAdmin';
import { Tarjeta } from '../../ui/Tarjeta';
export function MantenimientosCliente() {
  const c = useConsulta(() => repo.mantenimientos());
  const { abrir } = useSolicitudServicio();
  const [estado, setEstado] = useState('pendiente');
  const [sucursal, setSucursal] = useState('');
  const [nombre, setNombre] = useState('');
  const [editar, setEditar] = useState<{ dato: Mantenimiento; accion: string } | null>(null);
  const [motivo, setMotivo] = useState('');
  const [fecha, setFecha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  useCambiosSinGuardar(!!editar, ocupado);
  async function guardar() {
    if (!editar || ocupado) return;
    setOcupado(true); setError('');
    try { await repo.mantenimiento(editar.dato.id, editar.dato.revision, editar.accion, motivo.trim(), fecha || undefined); setEditar(null); c.actualizar(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No pudimos registrar la decisión.'); }
    finally { setOcupado(false); }
  }
  const sucursales = [...new Set(c.datos?.map(m => m.sucursal).filter((s): s is string => !!s))];
  const filas = c.datos?.filter(m => (!estado || m.estado === estado) && (!sucursal || m.sucursal === sucursal)
    && (!nombre.trim() || m.nombre.toLocaleLowerCase().includes(nombre.trim().toLocaleLowerCase())));
  return <View style={{ gap: 14 }}>
    <Texto variante="subtitulo">Mantenimiento recomendado</Texto>
    <Aviso>Son recomendaciones, no contrataciones. Crear una solicitud requiere que confirmes sus datos y ubicación.
      Una nueva intervención puede sustituir una recomendación anterior.</Aviso>
    <FiltroAdmin etiqueta="Estado de mantenimiento" valor={estado} onChange={setEstado} deshabilitado={!!editar}
      opciones={[['pendiente', 'Pendientes'], ['solicitado', 'Con solicitud'], ['descartado', 'Descartados'], ['sustituida', 'Sustituidas'], ['', 'Todos']]} />
    <FiltroAdmin etiqueta="Sucursal de mantenimiento" valor={sucursal} onChange={setSucursal} deshabilitado={!!editar}
      opciones={[['', 'Todas'], ...sucursales.map(s => [s, s] as const)]} />
    <CampoTexto etiqueta="Buscar equipo" value={nombre} onChangeText={setNombre} editable={!editar} />
    {c.error || error ? <Aviso tono="peligro">{error || c.error}</Aviso> : null}
    <BotonPrimario titulo="Actualizar mantenimiento" variante="secundario" deshabilitado={ocupado || !!editar} onPress={c.actualizar} />
    {editar ? <Tarjeta style={{ gap: 10 }}>
      <Texto variante="subtitulo">{editar.accion === 'posponer' ? 'Posponer' : 'Descartar'} recomendación de {editar.dato.nombre}</Texto>
      {editar.accion === 'posponer' ? <CampoFecha etiqueta="Nueva fecha recomendada" value={fecha} onChange={setFecha} deshabilitado={ocupado} /> : null}
      <CampoTexto etiqueta="Motivo" value={motivo} multiline maxLength={1000} editable={!ocupado} onChangeText={setMotivo} />
      <BotonPrimario titulo="Confirmar decisión" cargando={ocupado} deshabilitado={motivo.trim().length < 10} onPress={() => void guardar()} />
      <BotonPrimario titulo="Descartar edición" variante="secundario" deshabilitado={ocupado} onPress={() => setEditar(null)} />
    </Tarjeta> : null}
    {!c.cargando && !filas?.length ? <Texto>Sin recomendaciones para estos filtros.</Texto> : null}
    {filas?.map(m => <Tarjeta key={m.id} style={{ gap: 10 }}>
      <Texto variante="cuerpoFuerte">{m.nombre}{m.sucursal ? ` · ${m.sucursal}` : ''}</Texto>
      <Texto>{m.fecha} · {m.estado}{m.vencido && m.estado === 'pendiente' ? ' · Vencido' : ''} · orden origen #{m.orden}</Texto>
      {m.motivo ? <Texto>{m.motivo}</Texto> : null}
      {m.ordenSiguiente ? <Texto>Solicitud vinculada #{m.ordenSiguiente}</Texto> : null}
      {m.estado === 'pendiente' ? <>
        <BotonPrimario titulo="Preparar solicitud de mantenimiento" deshabilitado={ocupado || !!editar}
          onPress={() => abrir(undefined, m.equipo, m.id)} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{['posponer', 'descartar'].map(a => <BotonPrimario key={a}
          titulo={a === 'posponer' ? 'Posponer recomendación' : 'Descartar recomendación'} variante="secundario" deshabilitado={ocupado || !!editar}
          onPress={() => { setMotivo(''); setFecha(''); setEditar({ dato: m, accion: a }); }} />)}</View>
      </> : null}
    </Tarjeta>)}
    <Texto variante="caption">Hasta 500 recomendaciones por cuenta.</Texto>
  </View>;
}
