import { Pagina } from '../models/Operacion';
import { Gestion, NuevaGestion } from '../models/Gestiones';

export interface GestionesRepository {
  listar(pagina: number, administracion?: boolean, orden?: number): Promise<Pagina<Gestion>>;
  crear(datos: NuevaGestion): Promise<{ id: number }>;
  responder(id: number, revision: number, estado: string, respuesta: string, ordenVinculada?: number): Promise<void>;
}
