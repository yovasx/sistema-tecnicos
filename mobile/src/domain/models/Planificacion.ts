export interface Visita {
  id: number; orden: number; tecnico: number; nombre: string; categoria: string; revision: number;
  tipo: string; estado: string; inicio: string | null; fin: string | null; venceEn: string | null;
  trayectoEn: string | null; llegadaEn: string | null; terminadaEn: string | null;
  motivo: string; resultado: string | null; origen: string; atrasada: boolean;
}
export interface Diagnostico {
  id: number; hallazgo: string; resultado: string; recomendacion: string; repuesto: string | null;
  responsable: string | null; fechaRepuesto: string | null; creadoEn: string;
}
export interface EntregaVersion {
  id: number; version: number; trabajo: string; entregadoEn: string; conformidad: string;
  respuesta: string | null; respondidaEn: string | null; mantenimiento: string | null; evidenciaDisponible: boolean;
}
export interface GestionAmpliada {
  visitas: Visita[]; diagnosticos: Diagnostico[]; entregas: EntregaVersion[];
  informes: { id: number; version: number; definitivo: boolean; emitidoEn: string }[];
  resultado: { cierre: string | null; correccionPendiente: boolean };
  asignaciones?: { intento: number; tecnico: number; enviada: string; estado: string; criterios: Record<string, unknown> }[];
}
export interface Agenda {
  visitas: Visita[]; limite: number;
  configuracion: { margenMinutos: number; duracionInmediataMinutos: number };
  tecnicos: { id: number; nombre: string }[];
  horarios: { tecnico: number; dia: number; desde: string; hasta: string }[];
}
export interface Mantenimiento {
  id: number; revision: number; orden: number; equipo: number; nombre: string; fecha: string; estado: string;
  motivo: string | null; ordenSiguiente: number | null; sucursal: string | null; vencido: boolean;
}
export interface DiagnosticoDatos {
  revision: number; hallazgo: string; resultado: string; recomendacion: string; repuesto?: string;
  responsable?: string; fechaRepuesto?: string;
}
