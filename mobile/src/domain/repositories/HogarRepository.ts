import { Direccion, GuardarDireccion, MuestraGpsCliente, Reputacion, RutaServicio, Seguimiento, SesionGpsCliente,
  TipoCalificaciones, FilaCalificacion, EstadoCalificacion } from '../models/Hogar';
import { Pagina } from '../models/Operacion';
import { EvidenciaServicio } from '../models/SolicitudServicio';
import { PerfilPropio } from '../models/Perfil';

export interface HogarRepository {
  direcciones(): Promise<Direccion[]>;
  guardarDireccion(id: number | null, datos: GuardarDireccion): Promise<Direccion>;
  quitarDireccion(id: number): Promise<void>;
  reputacion(): Promise<Reputacion>;
  calificaciones(tipo: TipoCalificaciones, pagina: number): Promise<Pagina<FilaCalificacion>>;
  estadoCalificacion(orden: number): Promise<EstadoCalificacion>;
  calificar(orden: number, puntaje: number, comentario: string, tecnico?: boolean): Promise<void>;
  foto(archivo: EvidenciaServicio): Promise<PerfilPropio>;
  quitarFoto(): Promise<PerfilPropio>;
  seguimiento(orden: number): Promise<Seguimiento>;
  ruta(orden: number): Promise<RutaServicio>;
  iniciarGpsCliente(orden: number, plataforma: string): Promise<SesionGpsCliente>;
  enviarGpsCliente(sesion: string, muestra: MuestraGpsCliente): Promise<void>;
  detenerGpsCliente(sesion: string): Promise<void>;
  conectar(orden: number, recibir: (dato: Seguimiento) => void,
    estado: (texto: string) => void): () => void;
}
