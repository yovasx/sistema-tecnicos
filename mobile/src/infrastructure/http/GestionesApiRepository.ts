import { Gestion, NuevaGestion } from '../../domain/models/Gestiones';
import { Pagina } from '../../domain/models/Operacion';
import { GestionesRepository } from '../../domain/repositories/GestionesRepository';
import { apiClient } from './apiClient';
import { traducirError } from './errores';

export class GestionesApiRepository implements GestionesRepository {
  async listar(pagina: number, administracion = false, orden?: number): Promise<Pagina<Gestion>> {
    try { return (await apiClient.get(administracion ? '/api/admin/gestiones' : '/api/gestiones',
      { params: { pagina, orden } })).data; } catch (e) { throw traducirError(e); }
  }
  async crear(datos: NuevaGestion): Promise<{ id: number }> {
    try { return (await apiClient.post('/api/gestiones', datos)).data; } catch (e) { throw traducirError(e); }
  }
  async responder(id: number, revision: number, estado: string, respuesta: string, ordenVinculada?: number): Promise<void> {
    try { await apiClient.post(`/api/admin/gestiones/${id}/responder`, { revision, estado, respuesta, ordenVinculada }); }
    catch (e) { throw traducirError(e); }
  }
}
