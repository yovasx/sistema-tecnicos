/** Contratos del backoffice operativo: solo datos reales de la API. */
export interface PaginaAdmin<T> {
  elementos: T[];
  total: number;
  pagina: number;
  tamano: number;
}

export interface Disputa {
  id: number;
  orden: number;
  categoria: string;
  estado: 'abierta' | 'en_revision' | 'resuelta';
  motivo: string;
  resolucion: string | null;
  abiertaPor: string | null;
  contraUsuario: string | null;
  administrador: string | null;
  abiertaEn: string;
  resueltaEn: string | null;
}

export interface Auditoria {
  id: number;
  origen: string;
  sujeto: string | null;
  sujetoId: number | null;
  actor: string | null;
  actorId: number | null;
  accion: string;
  motivo: string | null;
  detalle: Record<string, unknown>;
  creadoEn: string;
}

export interface NotificacionSistema {
  id: number;
  usuarioId: number;
  usuario: string | null;
  orden: number | null;
  tipo: string;
  mensaje: string;
  leido: boolean;
  enviadoEn: string;
}
