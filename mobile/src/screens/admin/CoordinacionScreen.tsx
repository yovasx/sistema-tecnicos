import { useState } from 'react';
import { View } from 'react-native';
import { gestionLocalRepository as repo } from '../../infrastructure/di';
import { useResponsive } from '../../theme/responsive';
import { useConsulta } from '../useConsulta';
import { AtencionLocal } from '../servicios/AtencionLocal';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { Encabezado } from '../../ui/Encabezado';
import { CampoTexto } from '../../ui/CampoTexto';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { TablaAdmin } from '../../ui/admin/TablaAdmin';
import { fechaHoraBolivia } from '../../ui/formato';
import { FiltroAdmin } from '../../ui/admin/FiltroAdmin';

const porcentaje = (n: number, d: number) => d ? `${(100 * n / d).toFixed(1)}% (${n}/${d})` : 'Sin muestra';
export function CoordinacionScreen() {
  const { esDesktop } = useResponsive();
  return esDesktop ? <Centro /> : <Aviso>Coordinación se utiliza desde el escritorio web.</Aviso>;
}
function Centro() {
  const [pagina, setPagina] = useState(0);
  const [estado, setEstado] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtros, setFiltros] = useState({ estado: '', busqueda: '' });
  const c = useConsulta(() => repo.panel(pagina, filtros.estado, filtros.busqueda), [pagina, filtros]);
  const [orden, setOrden] = useState<number | null>(null);
  const [edicion, setEdicion] = useState(false);
  const [buscarOrden, setBuscarOrden] = useState('');
  const i = c.datos?.indicadores;
  return <View style={{ gap: 20 }}>
    <Encabezado titulo="Coordinación de atenciones" subtitulo="Una empresa local: asignación, continuidad y cierre responsable." />
    <BotonPrimario titulo="Actualizar centro de coordinación" variante="secundario" deshabilitado={c.cargando || edicion} onPress={c.actualizar} />
    {c.error ? <Aviso tono="peligro">{c.error}</Aviso> : null}
    {i ? <>
      <Texto variante="caption">Cohorte de solicitudes creadas entre {fechaHoraBolivia(c.datos!.desde)} y {fechaHoraBolivia(c.datos!.hasta)}.</Texto>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Metrica titulo="Solicitudes creadas" valor={String(i.creadas)} />
        <Metrica titulo="Finalizadas / creadas" valor={porcentaje(i.finalizadas, i.creadas)} />
        <Metrica titulo="Canceladas / creadas" valor={porcentaje(i.canceladas, i.creadas)} />
        <Metrica titulo="Aún sin asignar / creadas" valor={porcentaje(i.sinAsignacion, i.creadas)} />
        <Metrica titulo="Asignación promedio" valor={i.minutosAsignacion === null ? 'Sin muestra' : `${i.minutosAsignacion.toFixed(1)} min · ${i.asignadas} casos`} />
        <Metrica titulo="Llegada promedio desde asignación" valor={i.minutosLlegada === null ? 'Sin muestra' : `${i.minutosLlegada.toFixed(1)} min · ${i.llegadas} casos`} />
        <Metrica titulo="Cotizaciones aceptadas / respondidas" valor={porcentaje(i.cotizacionesAceptadas, i.cotizacionesRespondidas)} />
        <Metrica titulo="Órdenes cerradas con reclamo / cerradas" valor={porcentaje(i.disputas, i.cerradas)} />
      </View>
      <Texto variante="caption">Promedios solo con ambas fechas registradas. Cotizaciones: se cuentan versiones aceptadas o rechazadas,
        no borradores ni vencidas. Un reclamo no implica culpabilidad. Estas métricas no son SLA contractuales ni ingresos.</Texto>
    </> : null}
    {c.datos ? <>
      <Texto variante="subtitulo">Control de visitas y calidad</Texto>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Metrica titulo="Sin asignar hace más de 24 h · todas las fechas" valor={String(c.datos.operativos.sinAsignarMas24h)} />
        <Metrica titulo="Llegadas dentro de franja / con horario y llegada" valor={porcentaje(c.datos.operativos.visitasEnFranja, c.datos.operativos.visitasConHorarioYLlegada)} />
        <Metrica titulo="Atención promedio por visita · sin pausas posteriores" valor={c.datos.operativos.minutosAtencion === null ? 'Sin muestra'
          : `${c.datos.operativos.minutosAtencion.toFixed(1)} min · ${c.datos.operativos.visitasConDuracion} casos`} />
        <Metrica titulo="Entregas observadas / revisadas" valor={porcentaje(c.datos.operativos.entregasObservadas, c.datos.operativos.entregasRevisadas)} />
        <Metrica titulo="Órdenes con más de una entrega" valor={String(c.datos.operativos.ordenesConCorreccion)} />
      </View>
      <Texto variante="caption">Cohorte de 30 días. Se excluyen duraciones históricas no registradas.
        La aceptación de cotizaciones conserva respuestas aunque luego se reemplace su versión.
        Una entrega antigua sin fecha de respuesta no se incorpora a esa muestra.</Texto>
      {c.datos.esperas.map(e => <Texto key={e.causa}>Espera por {e.causa}: {e.casos} intervalos · {e.minutos.toFixed(1)} min acumulados,
        incluyendo pausas abiertas.</Texto>)}
      {c.datos.cierres.map(e => <Texto key={e.resultado}>Resultado {e.resultado.replaceAll('_', ' ')}: {e.casos} órdenes.</Texto>)}
    </> : null}
    <Texto variante="subtitulo">Atenciones que requieren seguimiento · todas las fechas</Texto>
    <FiltroAdmin etiqueta="Estado de atención" valor={estado} onChange={setEstado} deshabilitado={edicion}
      opciones={[['', 'Todos'], ['solicitado', 'Solicitado'], ['en_camino', 'En camino'], ['en_diagnostico', 'En diagnóstico'], ['en_reparacion', 'En reparación']]} />
    <CampoTexto etiqueta="Buscar por situación o categoría" value={busqueda} maxLength={100} editable={!edicion} onChangeText={setBusqueda} />
    <BotonPrimario titulo="Aplicar filtros de coordinación" variante="secundario" deshabilitado={edicion}
      onPress={() => { setPagina(0); setFiltros({ estado, busqueda: busqueda.trim() }); }} />
    <CampoTexto etiqueta="Consultar otra orden por ID" value={buscarOrden} maxLength={12}
      editable={!edicion} onChangeText={v => setBuscarOrden(v.replace(/\D/g, ''))} />
    <BotonPrimario titulo="Abrir atención por ID" variante="secundario" deshabilitado={edicion || !Number(buscarOrden)}
      onPress={() => setOrden(Number(buscarOrden))} />
    {c.datos ? <TablaAdmin filas={c.datos.pendientes} clave={p => String(p.orden)}
      pagina={pagina} tamano={50} total={c.datos.totalPendientes} ocupado={edicion || c.cargando} onPagina={setPagina} anchoMinimo={760}
      columnas={[
        { clave: 'orden', titulo: 'ORDEN', ancho: 170, render: p => <Texto>#{p.orden} · {p.categoria}</Texto> },
        { clave: 'motivo', titulo: 'SITUACIÓN', render: p => <View style={{ gap: 4 }}><Texto>{p.motivo}</Texto>
          <Texto variante="caption">{p.estado.replaceAll('_', ' ')} · {fechaHoraBolivia(p.creadoEn)}</Texto></View> },
        { clave: 'abrir', titulo: 'ACCIÓN', ancho: 160, render: p => <BotonPrimario titulo="Gestionar atención"
          variante="secundario" tamano="escritorio" deshabilitado={edicion} onPress={() => setOrden(p.orden)} /> },
      ]} /> : null}
    {orden ? <View style={{ gap: 16 }}>
      <Texto variante="subtitulo">Gestión de orden #{orden}</Texto>
      <BotonPrimario titulo="Cerrar gestión de atención" variante="secundario" deshabilitado={edicion} onPress={() => setOrden(null)} />
      <AtencionLocal key={orden} orden={orden} modo="coordinacion" onCambio={c.actualizar} onEdicion={setEdicion} />
      <ExplicacionAsignacion key={`c${orden}`} orden={orden} />
    </View> : null}
    <Aviso>La empresa no cobra automáticamente por ausencia, cancelación o diagnóstico. Sin reparación autorizada,
      coordinación puede cerrar la orden con motivo. Para cambiar de técnico se cancela y se crea otra solicitud:
      no se sobrescriben asignaciones ni se pierden conversaciones anteriores.</Aviso>
  </View>;
}
function Metrica({ titulo, valor }: { titulo: string; valor: string }) {
  return <Tarjeta style={{ gap: 6, flexGrow: 1, flexBasis: 240 }}><Texto variante="caption">{titulo}</Texto><Texto variante="subtitulo">{valor}</Texto></Tarjeta>;
}
function ExplicacionAsignacion({ orden }: { orden: number }) {
  const c = useConsulta(() => repo.candidatos(orden), [orden]);
  return <Tarjeta style={{ gap: 12 }}>
    <Texto variante="subtitulo">Asignación explicable</Texto>
    <Texto>Elegibilidad: especialidad, zona, cuenta habilitada, disponibilidad y ausencia de otra atención.
      Entre elegibles: distancia reciente si existe, reputación y mayor tiempo sin asignación; ID como último desempate.
      No se exige activar GPS fuera de un trayecto.</Texto>
    {c.error ? <Aviso tono="peligro">{c.error}</Aviso> : null}
    {!c.cargando && !c.datos?.length ? <Texto>No hay técnicos habilitados con esta especialidad.</Texto> : null}
    {c.datos?.map(p => <View key={p.tecnico} style={{ gap: 4 }}>
      <Texto variante="cuerpoFuerte">{p.nombre} · {p.especialidad}</Texto>
      <Texto>Zona: {p.cobertura ? 'compatible' : 'fuera de cobertura'} · {p.disponible ? 'Disponible' : 'No disponible'} ·
        {p.sinServicio ? ' Sin otra atención' : ' Ya tiene atención'}</Texto>
      <Texto variante="caption">{p.distanciaMetros === null ? 'Sin distancia reciente; no se presume cercanía' : `${Math.round(p.distanciaMetros)} m geodésicos`}
        {' · '}Índice de reputación: {p.reputacion} · Última asignación: {p.ultimaAsignacion ? fechaHoraBolivia(p.ultimaAsignacion) : 'Sin asignaciones registradas'}</Texto>
    </View>)}
    <Texto variante="caption">Evaluación actual, no reconstrucción de una ubicación histórica. No son rutas viales ni una predicción de tráfico.</Texto>
  </Tarjeta>;
}
