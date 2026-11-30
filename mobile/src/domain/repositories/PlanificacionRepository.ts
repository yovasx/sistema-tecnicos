import { Agenda, DiagnosticoDatos, GestionAmpliada, Mantenimiento } from '../models/Planificacion';
export interface PlanificacionRepository {
  agenda(desde: string, hasta: string, tecnico?: number): Promise<Agenda>;
  gestion(orden: number): Promise<GestionAmpliada>;
  proponer(orden: number, datos: { tecnico: number; revision: number; inicio: string; fin: string; motivo: string }): Promise<void>;
  horario(tecnico: number, dia: number, desde: string, hasta: string): Promise<void>;
  configuracion(margenMinutos: number, duracionInmediataMinutos: number, motivo: string): Promise<void>;
  visita(id: number, revision: number, accion: string, motivo: string): Promise<void>;
  diagnostico(orden: number, datos: DiagnosticoDatos): Promise<void>;
  correccion(orden: number, revision: number, motivo: string): Promise<void>;
  cierre(orden: number, revision: number, accion: string, motivo: string): Promise<void>;
  emitir(orden: number): Promise<void>;
  descargarInforme(orden: number, informe: number): Promise<void>;
  descargarEntrega(orden: number, entrega: number): Promise<void>;
  mantenimientos(): Promise<Mantenimiento[]>;
  mantenimiento(id: number, revision: number, accion: string, motivo: string, fecha?: string): Promise<void>;
}
