import { View } from 'react-native';
import { CampoTexto } from './CampoTexto';
import { FiltroAdmin } from './admin/FiltroAdmin';
export interface CampoFechaProps {
  etiqueta: string; value: string; onChange: (valor: string) => void;
  tipo?: 'date' | 'time' | 'datetime-local'; deshabilitado?: boolean;
}
/** Selectores numéricos portables, sin dependencias nativas adicionales. */
export function CampoFecha({ etiqueta, value, onChange, tipo = 'date', deshabilitado }: CampoFechaProps) {
  const fecha = value.split('T')[0];
  const hora = tipo === 'time' ? value : value.split('T')[1] ?? '09:00';
  const [ano, mes, dia] = fecha.split('-');
  const [hh, mm] = hora.split(':');
  function cambiar(a = ano || String(new Date().getFullYear()), m = mes || '01', d = dia || '01', h = hh || '09', min = mm || '00') {
    onChange(tipo === 'time' ? `${h}:${min}` : `${a}-${m}-${d}${tipo === 'datetime-local' ? `T${h}:${min}` : ''}`);
  }
  const opciones = (n: number) => Array.from({ length: n }, (_, i) => { const v = String(i + 1).padStart(2, '0'); return [v, v] as const; });
  return <View style={{ gap: 8 }}>
    {tipo !== 'time' ? <>
      <CampoTexto etiqueta={`${etiqueta} · año`} value={ano ?? ''} maxLength={4} keyboardType="number-pad"
        editable={!deshabilitado} onChangeText={v => cambiar(v)} />
      <FiltroAdmin etiqueta="Mes" valor={mes ?? '01'} opciones={opciones(12)} deshabilitado={deshabilitado}
        onChange={v => cambiar(undefined, v)} />
      <FiltroAdmin etiqueta="Día" valor={dia ?? '01'} opciones={opciones(31)} deshabilitado={deshabilitado}
        onChange={v => cambiar(undefined, undefined, v)} />
    </> : null}
    {tipo !== 'date' ? <>
      <CampoTexto etiqueta={`${etiqueta} · hora (00–23)`} value={hh ?? '09'} maxLength={2} keyboardType="number-pad"
        editable={!deshabilitado} onChangeText={v => cambiar(undefined, undefined, undefined, v)} />
      <CampoTexto etiqueta="Minutos (00–59)" value={mm ?? '00'} maxLength={2} keyboardType="number-pad"
        editable={!deshabilitado} onChangeText={v => cambiar(undefined, undefined, undefined, undefined, v)} />
    </> : null}
  </View>;
}
