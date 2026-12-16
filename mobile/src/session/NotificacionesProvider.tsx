import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { operacionRepository } from '../infrastructure/di';
import { useConsulta } from '../screens/useConsulta';
import { useActualizacionVisible } from '../screens/useActualizacionVisible';
import { Aviso } from '../ui/Aviso';
import { BotonPrimario } from '../ui/BotonPrimario';

const Contexto = createContext({ pendientes: 0, ultima: 0, actualizar: () => {} });

/** Avisos de la cuenta visible. No pretende entregar push con la aplicación cerrada. */
export function NotificacionesProvider({ children }: { children: ReactNode }) {
  const c = useConsulta(() => operacionRepository.resumenNotificaciones());
  const ultima = useRef<number | null>(null);
  const [aviso, setAviso] = useState(false);
  useActualizacionVisible(c.actualizar, c.cargando, 5000);
  useEffect(() => {
    if (!c.datos) return;
    if (ultima.current !== null && c.datos.ultima > ultima.current && c.datos.pendientes > 0) setAviso(true);
    ultima.current = c.datos.ultima;
  }, [c.datos]);
  return <Contexto.Provider value={{ pendientes: c.datos?.pendientes ?? 0, ultima: c.datos?.ultima ?? 0, actualizar: c.actualizar }}>
    <View style={{ flex: 1 }}>
      {aviso ? <View style={{ padding: 12, gap: 6 }} accessibilityLiveRegion="polite">
        <Aviso titulo="Tienes novedades en Fixly">Consulta Notificaciones para revisar los mensajes y cambios de tus servicios.</Aviso>
        <BotonPrimario titulo="Ocultar aviso de novedades" variante="secundario" onPress={() => setAviso(false)} />
      </View> : null}
      {children}
    </View>
  </Contexto.Provider>;
}

export function useNotificaciones() { return useContext(Contexto); }
