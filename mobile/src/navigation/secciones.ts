import { ComponentType } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { InicioCliente } from '../screens/cliente/InicioCliente';
import { MisServicios } from '../screens/cliente/MisServicios';
import { NotificacionesCliente } from '../screens/cliente/NotificacionesCliente';
import { PerfilCliente } from '../screens/cliente/PerfilCliente';
import { InicioEmpresa } from '../screens/empresa/InicioEmpresa';
import { OrdenesEmpresa } from '../screens/empresa/OrdenesEmpresa';
import { FacturacionEmpresa } from '../screens/empresa/FacturacionEmpresa';
import { PerfilEmpresa } from '../screens/empresa/PerfilEmpresa';
import { PanelTecnico } from '../screens/tecnico/PanelTecnico';
import { ServiciosTecnico } from '../screens/tecnico/ServiciosTecnico';
import { PerfilTecnico } from '../screens/tecnico/PerfilTecnico';
import { CoberturaTecnico } from '../screens/tecnico/CoberturaTecnico';
import { CoberturasAdminScreen } from '../screens/admin/CoberturasAdminScreen';
import { DashboardAdminScreen } from '../screens/admin/DashboardAdminScreen';
import { UsuariosAdminScreen } from '../screens/admin/UsuariosAdminScreen';
import { CatalogoAdminScreen } from '../screens/admin/CatalogoAdminScreen';
import { ValidacionAdminScreen } from '../screens/admin/ValidacionAdminScreen';
import { TecnicosAdminScreen } from '../screens/admin/TecnicosAdminScreen';
import { OrdenesAdminScreen } from '../screens/admin/OrdenesAdminScreen';
import { MiPerfilAdminScreen } from '../screens/admin/MiPerfilAdminScreen';
import { DisputasAdminScreen } from '../screens/admin/DisputasAdminScreen';
import { AuditoriaAdminScreen } from '../screens/admin/AuditoriaAdminScreen';
import { NotificacionesAdminScreen } from '../screens/admin/NotificacionesAdminScreen';
import { ReportesAdminScreen } from '../screens/admin/ReportesAdminScreen';
import { CoordinacionScreen } from '../screens/admin/CoordinacionScreen';
import { EquiposCliente } from '../screens/cliente/EquiposCliente';
import { AgendaScreen } from '../screens/servicios/AgendaScreen';
import { GestionesAdminScreen } from '../screens/admin/GestionesAdminScreen';

export interface Seccion {
  clave: string;
  titulo: string;
  icono: keyof typeof Ionicons.glyphMap;
  pantalla: ComponentType;
  grupo?: string;
  pendiente?: boolean;
  /** Colas accesibles desde Técnicos y dashboard, sin duplicar entradas del sidebar. */
  oculta?: boolean;
}

/**
 * Una sola lista de secciones por rol y perfil: alimenta el sidebar de
 * escritorio. En el teléfono se siguen usando las tabs, con el mismo orden.
 */
export function seccionesClientePersona(): Seccion[] {
  return [
    { clave: 'inicio', titulo: 'Inicio', icono: 'home', pantalla: InicioCliente },
    { clave: 'servicios', titulo: 'Servicios', icono: 'construct', pantalla: MisServicios },
    { clave: 'equipos', titulo: 'Mis equipos', icono: 'hardware-chip', pantalla: EquiposCliente },
    { clave: 'agenda', titulo: 'Agenda', icono: 'calendar', pantalla: AgendaScreen },
    {
      clave: 'notificaciones',
      titulo: 'Notificaciones',
      icono: 'notifications',
      pantalla: NotificacionesCliente,
    },
    { clave: 'perfil', titulo: 'Mi cuenta', icono: 'person', pantalla: PerfilCliente },
  ];
}

export function seccionesEmpresa(): Seccion[] {
  return [
    { clave: 'inicio', titulo: 'Inicio', icono: 'home', pantalla: InicioEmpresa },
    { clave: 'ordenes', titulo: 'Órdenes', icono: 'receipt', pantalla: OrdenesEmpresa },
    { clave: 'equipos', titulo: 'Equipos y sucursales', icono: 'hardware-chip', pantalla: EquiposCliente },
    { clave: 'agenda', titulo: 'Agenda', icono: 'calendar', pantalla: AgendaScreen },
    { clave: 'facturacion', titulo: 'Costos autorizados', icono: 'receipt', pantalla: FacturacionEmpresa },
    { clave: 'notificaciones', titulo: 'Notificaciones', icono: 'notifications', pantalla: NotificacionesCliente },
    { clave: 'perfil', titulo: 'Mi cuenta', icono: 'person', pantalla: PerfilEmpresa },
  ];
}

export function seccionesTecnico(): Seccion[] {
  return [
    { clave: 'panel', titulo: 'Panel', icono: 'speedometer', pantalla: PanelTecnico },
    { clave: 'agenda', titulo: 'Agenda', icono: 'calendar', pantalla: AgendaScreen },
    { clave: 'servicios', titulo: 'Servicios', icono: 'construct', pantalla: ServiciosTecnico },
    { clave: 'cobertura', titulo: 'Mi cobertura', icono: 'map', pantalla: CoberturaTecnico },
    { clave: 'notificaciones', titulo: 'Notificaciones', icono: 'notifications', pantalla: NotificacionesCliente },
    { clave: 'perfil', titulo: 'Mi cuenta', icono: 'person', pantalla: PerfilTecnico },
  ];
}

/** W42–W61: secciones del backoffice, incluido el directorio técnico W61. */
export function seccionesAdmin(): Seccion[] {
  const secciones: Seccion[] = [
    { clave: 'dashboard', titulo: 'Resumen', icono: 'grid', pantalla: DashboardAdminScreen },
    { clave: 'operacion', titulo: 'Coordinación', icono: 'clipboard', pantalla: CoordinacionScreen },
    { clave: 'agenda', titulo: 'Agenda', icono: 'calendar', pantalla: AgendaScreen },
    { clave: 'perfil', titulo: 'Mi perfil', icono: 'person-circle', pantalla: MiPerfilAdminScreen },
    { clave: 'gestiones', titulo: 'Gestiones', icono: 'help-buoy', pantalla: GestionesAdminScreen },
    { clave: 'ordenes', titulo: 'Órdenes', icono: 'receipt', pantalla: OrdenesAdminScreen },
    { clave: 'usuarios', titulo: 'Usuarios', icono: 'people', pantalla: UsuariosAdminScreen },
    { clave: 'tecnicos', titulo: 'Técnicos', icono: 'construct', pantalla: TecnicosAdminScreen },
    { clave: 'coberturas', titulo: 'Revisar coberturas', icono: 'map', pantalla: CoberturasAdminScreen, oculta: true },
    {
      clave: 'validacion',
      titulo: 'Validar técnicos',
      icono: 'checkmark-circle',
      pantalla: ValidacionAdminScreen,
      oculta: true,
    },
    { clave: 'disputas', titulo: 'Disputas', icono: 'warning', pantalla: DisputasAdminScreen },
    { clave: 'auditoria', titulo: 'Auditoría', icono: 'document-text', pantalla: AuditoriaAdminScreen },
    { clave: 'catalogo', titulo: 'Catálogo', icono: 'list', pantalla: CatalogoAdminScreen },
    { clave: 'reportes', titulo: 'Reportes', icono: 'bar-chart', pantalla: ReportesAdminScreen },
    {
      clave: 'notificaciones',
      titulo: 'Notificaciones',
      icono: 'notifications',
      pantalla: NotificacionesAdminScreen,
    },
  ];
  const grupos: [string, string[]][] = [
    ['Inicio', ['dashboard', 'operacion']],
    ['Personas', ['usuarios', 'tecnicos', 'validacion', 'coberturas']],
    ['Operación', ['agenda', 'ordenes', 'gestiones', 'disputas']],
    ['Análisis', ['reportes']],
    ['Administración', ['catalogo', 'notificaciones', 'auditoria']],
    ['Mi cuenta', ['perfil']],
  ];
  return grupos.flatMap(([grupo, claves]) => claves.map(clave => ({
    ...buscarSeccion(secciones, clave), grupo,
  })));
}

function buscarSeccion(secciones: Seccion[], clave: string): Seccion {
  const seccion = secciones.find(s => s.clave === clave);
  if (!seccion) throw new Error(`La sección ${clave} no tiene una pantalla configurada.`);
  return seccion;
}
