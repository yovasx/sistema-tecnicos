import { PlanificacionRepository } from '../../domain/repositories/PlanificacionRepository';
import { Agenda, DiagnosticoDatos, GestionAmpliada, Mantenimiento } from '../../domain/models/Planificacion';
import { apiClient } from './apiClient';
import { traducirError } from './errores';
import { descargarEvidenciaOrden } from '../storage/evidenciaOrden';
export class PlanificacionApiRepository implements PlanificacionRepository {
  private async get<T>(ruta: string): Promise<T> {
    try { return (await apiClient.get<T>(ruta)).data; } catch (e) { throw traducirError(e); }
  }
  private async post(ruta: string, datos: unknown): Promise<void> {
    try { await apiClient.post(ruta, datos); } catch (e) { throw traducirError(e); }
  }
  agenda(desde: string, hasta: string, tecnico?: number) {
    return this.get<Agenda>(`/api/agenda?desde=${desde}&hasta=${hasta}${tecnico ? `&tecnico=${tecnico}` : ''}`);
  }
  gestion(orden: number) { return this.get<GestionAmpliada>(`/api/servicios/${orden}/gestion`); }
  proponer(orden: number, datos: { tecnico: number; revision: number; inicio: string; fin: string; motivo: string }) {
    return this.post(`/api/admin/agenda/${orden}/proponer`, datos);
  }
  async horario(tecnico: number, dia: number, desde: string, hasta: string) {
    try { await apiClient.put('/api/admin/agenda/horario', { tecnico, dia, desde, hasta }); } catch (e) { throw traducirError(e); }
  }
  async configuracion(margenMinutos: number, duracionInmediataMinutos: number, motivo: string) {
    try { await apiClient.put('/api/admin/agenda/configuracion', { margenMinutos, duracionInmediataMinutos, motivo }); } catch (e) { throw traducirError(e); }
  }
  visita(id: number, revision: number, accion: string, motivo: string) { return this.post(`/api/agenda/visitas/${id}`, { revision, accion, motivo }); }
  diagnostico(orden: number, datos: DiagnosticoDatos) { return this.post(`/api/servicios/${orden}/diagnostico`, datos); }
  correccion(orden: number, revision: number, motivo: string) { return this.post(`/api/admin/agenda/${orden}/correccion`, { revision, accion: 'corregir', motivo }); }
  cierre(orden: number, revision: number, accion: string, motivo: string) { return this.post(`/api/admin/agenda/${orden}/cierre`, { revision, accion, motivo }); }
  emitir(orden: number) { return this.post(`/api/servicios/${orden}/informes`, {}); }
  descargarInforme(orden: number, informe: number) {
    return descargarEvidenciaOrden(orden, 'html', `/api/servicios/${orden}/informes/${informe}`, `informe-${orden}-${informe}.html`);
  }
  descargarEntrega(orden: number, entrega: number) { return descargarEvidenciaOrden(orden, 'bin', `/api/servicios/${orden}/entregas/${entrega}/evidencia`); }
  mantenimientos() { return this.get<Mantenimiento[]>('/api/mantenimientos'); }
  mantenimiento(id: number, revision: number, accion: string, motivo: string, fecha?: string) {
    return this.post(`/api/mantenimientos/${id}`, { revision, accion, motivo, fecha });
  }
}
