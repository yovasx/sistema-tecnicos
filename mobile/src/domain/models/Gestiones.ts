export type TipoGestion = 'ayuda' | 'identidad' | 'desactivacion' | 'datos_personales'
  | 'relevo' | 'reincidencia' | 'contacto' | 'repuesto' | 'comentario' | 'error_valoracion';
export interface NuevaGestion { clave: string; tipo: TipoGestion; orden?: number; motivo: string }
export interface Gestion {
  id: number; usuario: number; tipo: TipoGestion; orden: number | null; solicitante: string; motivo: string;
  estado: 'pendiente' | 'en_revision' | 'resuelta' | 'rechazada'; revision: number;
  respuesta: string | null; ordenVinculada: number | null; creadaEn: string;
  eventos: { estado: string; respuesta: string; ordenVinculada: number | null; creadoEn: string }[];
}
export const tiposGestion: Record<TipoGestion, string> = {
  ayuda: 'Solicitar ayuda', identidad: 'Solicitar corrección documental',
  desactivacion: 'Solicitar desactivación', datos_personales: 'Consultar tratamiento de mis datos',
  relevo: 'Solicitar relevo por enfermedad u otra causa', reincidencia: 'Reportar reincidencia',
  contacto: 'Registrar intento de contacto', repuesto: 'Actualizar espera de repuesto',
  comentario: 'Reportar comentario recibido', error_valoracion: 'Solicitar revisión de error en mi valoración',
};
