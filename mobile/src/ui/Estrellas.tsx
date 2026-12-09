import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colores } from '../theme/tokens';
import { Texto } from './Texto';

/** Una escala con nombre accesible; la versión de consulta no agrega controles falsos. */
export function Estrellas({ valor, onChange, bloqueado = false }: {
  valor: number; onChange?: (n: number) => void; bloqueado?: boolean;
}) {
  if (!onChange) return <View accessible accessibilityLabel={`${valor.toFixed(1)} de 5 estrellas`}
    style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
    {[1, 2, 3, 4, 5].map(n => <Ionicons key={n}
      name={valor >= n ? 'star' : valor >= n - 0.5 ? 'star-half' : 'star-outline'}
      size={20} color={colores.advertencia} />)}
  </View>;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {[1, 2, 3, 4, 5].map(n => <Pressable key={n} accessibilityRole="button"
      accessibilityLabel={`Calificar con ${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
      aria-pressed={valor === n}
      accessibilityState={{ selected: valor === n, disabled: bloqueado }} disabled={bloqueado}
      onPress={() => onChange(n)} style={({ pressed }) => ({
        minWidth: 46, minHeight: 58, borderRadius: 12, padding: 8, alignItems: 'center', gap: 2,
        borderWidth: 1, borderColor: valor === n ? colores.marca : colores.linea,
        backgroundColor: valor === n ? colores.marcaSuave : colores.superficie,
        opacity: bloqueado ? 0.6 : pressed ? 0.75 : 1,
      })}>
      <Ionicons name={n <= valor ? 'star' : 'star-outline'} size={25} color={colores.advertencia} />
      <Texto variante="caption">{n}</Texto>
    </Pressable>)}
  </View>;
}
