import { View } from 'react-native';
import { useResponsive } from '../../theme/responsive';
import { Aviso } from '../../ui/Aviso';
import { Encabezado } from '../../ui/Encabezado';
import { GestionesPanel } from '../servicios/GestionesPanel';

export function GestionesAdminScreen() {
  const { esDesktop } = useResponsive();
  if (!esDesktop) return <Aviso>Las gestiones se revisan desde el backoffice web.</Aviso>;
  return <View style={{ gap: 20 }}>
    <Encabezado titulo="Gestiones" subtitulo="Ayuda, continuidad, solicitudes de cuenta y revisión de comentarios." />
    <GestionesPanel administracion />
  </View>;
}
