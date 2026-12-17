import {
  Auditoria,
  Disputa,
  NotificacionSistema,
  PaginaAdmin,
} from '../models/Backoffice';

export interface BackofficeRepository {
  disputas(estado: string, pagina: number): Promise<PaginaAdmin<Disputa>>;
  revisarDisputa(id: number, estado: 'en_revision' | 'resuelta', resolucion: string): Promise<void>;
  propiasDisputas(pagina: number, orden?: number): Promise<PaginaAdmin<Disputa>>;
  abrirDisputa(orden: number, motivo: string): Promise<void>;
  auditoria(origen: string, pagina: number): Promise<PaginaAdmin<Auditoria>>;
  notificaciones(tipo: string, pagina: number): Promise<PaginaAdmin<NotificacionSistema>>;
  descargarReporte(desde: string, hasta: string, formato?: 'csv' | 'pdf'): Promise<void>;
  descargarRespaldo(passwordAdmin: string): Promise<void>;
}
