import { Atencion } from './models/GestionLocal';

export type ParticipanteAtencion = 'cliente' | 'tecnico' | 'coordinacion';

/** Orientación de lectura. Los permisos y las transiciones siguen en el servidor. */
export function siguienteAccionServicio(a: Atencion, modo: ParticipanteAtencion): string {
  if (a.estado === 'cancelado') return 'La atención está cerrada. Consulta el resultado y su informe; el historial se conserva.';
  if (a.estado === 'finalizado') return modo === 'cliente'
    ? 'El servicio finalizó. Puedes descargar el informe, calificar o reportar una reincidencia.'
    : 'El servicio finalizó. Consulta el informe y las calificaciones privadas.';
  if (a.conformidad === 'observado') return modo === 'coordinacion'
    ? 'Revisa la observación y decide si autorizas una corrección o un cierre justificado.'
    : 'La entrega fue observada. Espera la revisión de coordinación; no se borrará la versión anterior.';
  if (a.conformidad === 'pendiente') return modo === 'cliente'
    ? 'Revisa el trabajo y su evidencia. Confirma conformidad o explica el problema con la entrega.'
    : 'El trabajo fue entregado. Falta la revisión del cliente; todavía no está finalizado.';
  if (a.pausaMotivo) return 'La atención está pausada. Coordina la continuación; una fecha estimada no reserva una nueva visita.';
  if (a.enTrayecto) return modo === 'cliente'
    ? 'El técnico está en trayecto. Abre el seguimiento si lo necesitas y genera el código solo cuando esté contigo.'
    : modo === 'tecnico'
      ? 'Autoriza el GPS si deseas compartir el avance. Al llegar, confirma el código que te muestra el cliente.'
      : 'Hay una visita en trayecto. Resuelve incidencias sin cambiar libremente el estado de la orden.';
  if (a.estado === 'solicitado') return a.busqueda === 'asignada'
    ? 'Ya hay un responsable. Consulta la visita propuesta o confirmada; aún no comenzó el viaje.'
    : a.busqueda === 'sin_disponibilidad'
      ? 'No se confirmó un técnico. Revisa los intentos disponibles o solicita ayuda de coordinación.'
      : 'La solicitud está registrada. Espera la asignación o una propuesta de visita; no hay precio ni llegada confirmados.';
  if (a.estado === 'en_diagnostico') return modo === 'tecnico'
    ? 'Registra el diagnóstico y envía una cotización si corresponde. No inicies una reparación sin autorización.'
    : 'Revisa el diagnóstico y las cotizaciones. Una aceptación autoriza trabajo, no acredita pago.';
  return modo === 'tecnico'
    ? 'Realiza solo el trabajo autorizado. Registra la entrega con evidencia o informa una incidencia.'
    : 'Consulta el trabajo autorizado y el chat. La finalización requiere entrega y conformidad o resolución justificada.';
}
