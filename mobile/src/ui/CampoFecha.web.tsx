import { View } from 'react-native';
import { Texto } from './Texto';
export interface CampoFechaProps {
  etiqueta: string; value: string; onChange: (valor: string) => void;
  tipo?: 'date' | 'time' | 'datetime-local'; deshabilitado?: boolean;
}
/** Selector del navegador; no se envían fechas hasta confirmar el formulario. */
export function CampoFecha({ etiqueta, value, onChange, tipo = 'date', deshabilitado }: CampoFechaProps) {
  return <View style={{ gap: 6, flexGrow: 1, minWidth: 180 }}>
    <Texto variante="etiqueta">{etiqueta}</Texto>
    <input aria-label={etiqueta} type={tipo} value={value} disabled={deshabilitado}
      onChange={e => onChange(e.target.value)} style={{ fontFamily: 'Inter_400Regular', padding: 12, fontSize: 16,
        border: '1px solid #9aaac3', borderRadius: 8, minHeight: 48, background: '#fff', color: '#172238' }} />
  </View>;
}
