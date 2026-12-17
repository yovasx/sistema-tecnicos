import { Platform } from 'react-native';
import axios from 'axios';
import {
  Auditoria,
  Disputa,
  NotificacionSistema,
  PaginaAdmin,
} from '../../domain/models/Backoffice';
import { BackofficeRepository } from '../../domain/repositories/BackofficeRepository';
import { apiClient } from './apiClient';
import { traducirError } from './errores';

/** Adaptador HTTP del backoffice. El reporte CSV se descarga solo en web. */
export class BackofficeApiRepository implements BackofficeRepository {
  private async get<T>(url: string): Promise<T> {
    try {
      return (await apiClient.get<T>(url)).data;
    } catch (e) {
      throw traducirError(e);
    }
  }

  private async post(url: string, datos: unknown): Promise<void> {
    try {
      await apiClient.post(url, datos);
    } catch (e) {
      throw traducirError(e);
    }
  }

  disputas(estado: string, pagina: number) {
    const filtro = estado ? `&estado=${encodeURIComponent(estado)}` : '';
    return this.get<PaginaAdmin<Disputa>>(`/api/admin/disputas?pagina=${pagina}${filtro}`);
  }

  revisarDisputa(id: number, estado: 'en_revision' | 'resuelta', resolucion: string) {
    return this.post(`/api/admin/disputas/${id}/revisar`, { estado, resolucion });
  }

  propiasDisputas(pagina: number, orden?: number) {
    return this.get<PaginaAdmin<Disputa>>(`/api/disputas?pagina=${pagina}${orden ? `&orden=${orden}` : ''}`);
  }

  abrirDisputa(orden: number, motivo: string) {
    return this.post('/api/disputas', { orden, motivo });
  }

  auditoria(origen: string, pagina: number) {
    const filtro = origen ? `&origen=${encodeURIComponent(origen)}` : '';
    return this.get<PaginaAdmin<Auditoria>>(`/api/admin/auditoria?pagina=${pagina}${filtro}`);
  }

  notificaciones(tipo: string, pagina: number) {
    const filtro = tipo ? `&tipo=${encodeURIComponent(tipo)}` : '';
    return this.get<PaginaAdmin<NotificacionSistema>>(`/api/admin/notificaciones?pagina=${pagina}${filtro}`);
  }

  async descargarReporte(desde: string, hasta: string, formato: 'csv' | 'pdf' = 'csv'): Promise<void> {
    if (Platform.OS !== 'web') {
      throw new Error('La descarga de reportes está disponible en el backoffice web.');
    }
    let blob: Blob;
    try {
      const respuesta = await apiClient.get<Blob>(`/api/admin/reportes/ordenes.${formato}`, {
        params: { desde, hasta },
        responseType: 'blob',
      });
      blob = respuesta.data;
    } catch (e) {
      throw await this.errorDescarga(e);
    }
    this.guardar(blob, `ordenes-${desde}-${hasta}.${formato}`);
  }

  async descargarRespaldo(passwordAdmin: string): Promise<void> {
    if (Platform.OS !== 'web') throw new Error('Los respaldos se descargan desde el backoffice web.');
    try {
      const respuesta = await apiClient.post<Blob>('/api/admin/respaldos', { passwordAdmin }, {
        responseType: 'blob', timeout: 110000,
      });
      this.guardar(respuesta.data, `fixly-base-${new Date().toISOString().slice(0, 10)}.dump`);
    } catch (e) {
      throw await this.errorDescarga(e);
    }
  }

  private async errorDescarga(error: unknown) {
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await error.response.data.text());
      } catch { /* Conserva el error genérico si la respuesta no contiene JSON. */ }
    }
    return traducirError(error);
  }

  private guardar(blob: Blob, nombre: string) {
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
  }
}
