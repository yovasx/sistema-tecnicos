import { EditarPerfil, PerfilPropio } from '../../domain/models/Perfil';
import { PerfilRepository } from '../../domain/repositories/PerfilRepository';
import { apiClient } from './apiClient';
import { traducirError } from './errores';

export class PerfilApiRepository implements PerfilRepository {
  async propio(): Promise<PerfilPropio> {
    try { return (await apiClient.get<PerfilPropio>('/api/perfil')).data; }
    catch (e) { throw traducirError(e); }
  }
  async editar(datos: EditarPerfil): Promise<PerfilPropio> {
    try { return (await apiClient.put<PerfilPropio>('/api/perfil', datos)).data; }
    catch (e) { throw traducirError(e); }
  }
  async cambiarPassword(actual: string, nueva: string): Promise<void> {
    try { await apiClient.post('/api/perfil/password', { actual, nueva }); }
    catch (e) { throw traducirError(e); }
  }
  async cerrarSesiones(): Promise<void> {
    try { await apiClient.post('/api/perfil/sesiones/cerrar'); }
    catch (e) { throw traducirError(e); }
  }
  async solicitarCambioCorreo(nuevo: string, password: string): Promise<string> {
    try { return (await apiClient.post<{ solicitud: string }>('/api/perfil/correo/solicitar', { nuevo, password })).data.solicitud; }
    catch (e) { throw traducirError(e); }
  }
  async confirmarCambioCorreo(solicitud: string, codigo: string): Promise<void> {
    try { await apiClient.post('/api/perfil/correo/confirmar', { solicitud, codigo }); }
    catch (e) { throw traducirError(e); }
  }
}
