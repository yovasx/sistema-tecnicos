import { View } from 'react-native';
import { Atencion } from '../../domain/models/GestionLocal';
import { ParticipanteAtencion, siguienteAccionServicio } from '../../domain/siguienteAccionServicio';
import { Texto } from '../../ui/Texto';
import { Aviso } from '../../ui/Aviso';
import { fechaHoraBolivia } from '../../ui/formato';

const estados: Record<string, string> = {
  solicitado: 'Solicitud registrada', en_camino: 'En camino', en_diagnostico: 'En diagnóstico',
  en_reparacion: 'En reparación', finalizado: 'Finalizado', cancelado: 'Cerrado sin reparación',
};

export function ResumenEstadoServicio({ atencion, modo }: { atencion: Atencion; modo: ParticipanteAtencion }) {
  return <View style={{ gap: 10 }}>
    <Texto variante="cuerpoFuerte">Estado de la orden: {estados[atencion.estado] ?? atencion.estado}</Texto>
    {atencion.enTrayecto ? <Texto>Visita actual: en trayecto. La etapa de la orden puede conservar un diagnóstico o reparación anterior.</Texto> : null}
    <Aviso titulo="Qué sigue">{siguienteAccionServicio(atencion, modo)}</Aviso>
    {atencion.llegadaVerificadaEn ? <Texto variante="caption">Encuentro confirmado: {fechaHoraBolivia(atencion.llegadaVerificadaEn)}</Texto> : null}
  </View>;
}
