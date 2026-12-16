import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSesion } from '../session/SesionProvider';
import { SolicitudServicioProvider } from '../session/SolicitudServicioProvider';
import { esClienteEmpresa } from '../domain/models/Sesion';
import { useResponsive } from '../theme/responsive';
import { DesktopShell } from '../layouts/DesktopShell';
import {
  seccionesAdmin,
  seccionesClientePersona,
  seccionesEmpresa,
  seccionesTecnico,
} from './secciones';
import { PublicoFlujo } from '../screens/publico/PublicoFlujo';
import { InicioCliente } from '../screens/cliente/InicioCliente';
import { MisServicios } from '../screens/cliente/MisServicios';
import { SolicitudServicioWizard } from '../screens/cliente/SolicitudServicioWizard';
import { NotificacionesCliente } from '../screens/cliente/NotificacionesCliente';
import { PerfilCliente } from '../screens/cliente/PerfilCliente';
import { InicioEmpresa } from '../screens/empresa/InicioEmpresa';
import { OrdenesEmpresa } from '../screens/empresa/OrdenesEmpresa';
import { FacturacionEmpresa } from '../screens/empresa/FacturacionEmpresa';
import { PerfilEmpresa } from '../screens/empresa/PerfilEmpresa';
import { PanelTecnico } from '../screens/tecnico/PanelTecnico';
import { ServiciosTecnico } from '../screens/tecnico/ServiciosTecnico';
import { PerfilTecnico } from '../screens/tecnico/PerfilTecnico';
import { CoberturaTecnico } from '../screens/tecnico/CoberturaTecnico';
import { AdminScreen } from '../screens/admin/AdminScreen';
import { Texto } from '../ui/Texto';
import { colores } from '../theme/tokens';
import { AccesoTecnico } from '../screens/tecnico/AccesoTecnico';
import { SeguimientoGpsProvider } from '../session/SeguimientoGpsProvider';
import { EquiposCliente } from '../screens/cliente/EquiposCliente';
import { Aviso } from '../ui/Aviso';
import { BotonPrimario } from '../ui/BotonPrimario';
import { NotificacionesProvider, useNotificaciones } from '../session/NotificacionesProvider';

const Tab = createBottomTabNavigator();

const ICONOS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Inicio: 'home',
  Servicios: 'construct',
  Notificaciones: 'notifications',
  Perfil: 'person',
  Ordenes: 'receipt',
  Facturacion: 'card',
  Panel: 'speedometer',
  Equipos: 'hardware-chip',
  Cobertura: 'map',
  Admin: 'settings',
};

/**
 * Navegación raíz.
 *
 * El shell depende del ancho de la ventana, no del aparato: en el navegador a
 * 1024 px o más se usa el layout de escritorio (sidebar + topbar) y en el
 * teléfono, o ventana angosta, las tabs de siempre. Las pantallas de contenido
 * son las mismas en los dos casos.
 *
 * `cargando` → splash; `anonimo` → flujo público (bienvenida/landing → tipo de
 * cuenta → registro o login); `autenticado` → shell por rol y perfil de cliente.
 */
export function RootNavigator() {
  const { estado, usuario, errorRestauracion, reintentarRestauracion, cerrarSesion } = useSesion();
  const { esDesktop } = useResponsive();

  if (estado === 'error') {
    return <View style={[estilos.splash, { padding: 24, gap: 16 }]}>
      <Texto variante="titulo">Comprobar sesión</Texto>
      <Aviso tono="advertencia">{errorRestauracion}</Aviso>
      <BotonPrimario titulo="Reintentar conexión de sesión" onPress={reintentarRestauracion} />
      <BotonPrimario titulo="Olvidar sesión y volver al inicio" variante="secundario" onPress={() => void cerrarSesion()} />
    </View>;
  }
  if (estado === 'cargando') {
    return (
      <View style={estilos.splash}>
        <Texto variante="display" color={colores.marca}>
          Fixly
        </Texto>
      </View>
    );
  }

  if (estado === 'autenticado') {
    const contenido = esDesktop ? (
      <ShellAutenticado key={usuario?.id} />
    ) : (
      <NavigationContainer>
        <View style={estilos.raiz}>
          <RootTabs />
        </View>
      </NavigationContainer>
    );
    if (usuario?.rol === 'cliente') {
      return (
        <NotificacionesProvider key={usuario.id}><SolicitudServicioProvider key={usuario.id}>
          {contenido}
          <SolicitudServicioWizard />
        </SolicitudServicioProvider></NotificacionesProvider>
      );
    }
    return usuario?.rol === 'tecnico' ? <AccesoTecnico><SeguimientoGpsProvider key={usuario.id}><NotificacionesProvider key={usuario.id}>{contenido}</NotificacionesProvider></SeguimientoGpsProvider></AccesoTecnico> : contenido;
  }

  return (
    <View style={estilos.raiz}>
      <PublicoFlujo />
    </View>
  );
}

/** Sidebar de escritorio según rol y perfil de cliente. */
function ShellAutenticado() {
  const { usuario } = useSesion();
  const rol = usuario?.rol ?? 'cliente';

  if (rol === 'cliente') {
    return esClienteEmpresa(usuario) ? (
      <DesktopShell secciones={seccionesEmpresa()} etiqueta="Cliente empresa" />
    ) : (
      <DesktopShell secciones={seccionesClientePersona()} etiqueta="Mi cuenta" />
    );
  }
  if (rol === 'tecnico') {
    return <DesktopShell secciones={seccionesTecnico()} etiqueta="Panel técnico" />;
  }
  return <DesktopShell secciones={seccionesAdmin()} etiqueta="Backoffice" />;
}

function RootTabs() {
  const { usuario } = useSesion();
  const rol = usuario?.rol ?? 'cliente';
  const empresa = esClienteEmpresa(usuario);

  if (rol === 'cliente') {
    return empresa ? <TabsEmpresa /> : <TabsClientePersona />;
  }
  if (rol === 'tecnico') {
    return <TabsTecnico />;
  }
  return <TabsAdmin />;
}

function TabsClientePersona() {
  const { pendientes } = useNotificaciones();
  return (
    <Tab.Navigator screenOptions={opcionesTabs}>
      <Tab.Screen name="Inicio" component={InicioCliente} options={{ title: 'Inicio' }} />
      <Tab.Screen name="Servicios" component={MisServicios} options={{ title: 'Servicios' }} />
      <Tab.Screen name="Equipos" component={EquiposCliente} options={{ title: 'Equipos' }} />
      <Tab.Screen
        name="Notificaciones"
        component={NotificacionesCliente}
        options={{ title: 'Notif.', tabBarBadge: pendientes || undefined }}
      />
      <Tab.Screen name="Perfil" component={PerfilCliente} options={{ title: 'Cuenta' }} />
    </Tab.Navigator>
  );
}

function TabsEmpresa() {
  return (
    <Tab.Navigator screenOptions={opcionesTabs}>
      <Tab.Screen name="Inicio" component={InicioEmpresa} options={{ title: 'Inicio' }} />
      <Tab.Screen name="Ordenes" component={OrdenesEmpresa} options={{ title: 'Órdenes' }} />
      <Tab.Screen name="Equipos" component={EquiposCliente} options={{ title: 'Equipos' }} />
      <Tab.Screen
        name="Facturacion"
        component={FacturacionEmpresa}
        options={{ title: 'Costos' }}
      />
      <Tab.Screen name="Perfil" component={PerfilEmpresa} options={{ title: 'Cuenta' }} />
    </Tab.Navigator>
  );
}

function TabsTecnico() {
  const { pendientes } = useNotificaciones();
  return (
    <Tab.Navigator screenOptions={opcionesTabs}>
      <Tab.Screen name="Panel" component={PanelTecnico} options={{ title: 'Panel' }} />
      <Tab.Screen name="Servicios" component={ServiciosTecnico} options={{ title: 'Servicios' }} />
      <Tab.Screen name="Cobertura" component={CoberturaTecnico} options={{ title: 'Cobertura' }} />
      <Tab.Screen name="Notificaciones" component={NotificacionesCliente} options={{ title: 'Notif.', tabBarBadge: pendientes || undefined }} />
      <Tab.Screen name="Perfil" component={PerfilTecnico} options={{ title: 'Cuenta' }} />
    </Tab.Navigator>
  );
}

function TabsAdmin() {
  return (
    <Tab.Navigator screenOptions={opcionesTabs}>
      <Tab.Screen name="Admin" component={AdminScreen} options={{ title: 'Panel' }} />
    </Tab.Navigator>
  );
}

const opcionesTabs = ({ route }: { route: { name: string } }) => ({
  tabBarActiveTintColor: colores.marca,
  tabBarInactiveTintColor: colores.secundario,
  tabBarIcon: ({ color, size }: { color: string; size: number }) => (
    <Ionicons name={ICONOS[route.name] ?? 'ellipse'} color={color} size={size} />
  ),
  tabBarStyle: {
    height: 64,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colores.linea,
    backgroundColor: colores.superficie,
  },
  tabBarLabelStyle: {
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
  },
  headerShown: false,
});

const estilos = StyleSheet.create({
  raiz: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  splash: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
