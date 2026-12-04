import { useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { hogarRepository } from '../../infrastructure/di';
import { Seguimiento } from '../../domain/models/Hogar';
import { posicionReciente } from '../../domain/seguimiento';

/** Un canal por vista visible. Nunca captura GPS ni solicita permisos por sí mismo. */
export function useSeguimientoEnVivo(orden: number, habilitado: boolean) {
  const nav = useContext(NavigationContext);
  const [foco, setFoco] = useState(nav?.isFocused() ?? true);
  const [visible, setVisible] = useState(AppState.currentState === 'active');
  const [datos, setDatos] = useState<Seguimiento | null>(null);
  const [estado, setEstado] = useState('');
  const [ahora, setAhora] = useState(Date.now());
  const [consultando, setConsultando] = useState(false);
  const generacion = useRef(0);
  const lecturas = useRef(0);
  const consulta = useRef(false);
  const activo = habilitado && foco && visible;
  useEffect(() => {
    const a = nav?.addListener('focus', () => setFoco(true));
    const b = nav?.addListener('blur', () => setFoco(false));
    const sub = AppState.addEventListener('change', s => setVisible(s === 'active'));
    const cambiar = () => setVisible(!document.hidden);
    if (Platform.OS === 'web') { cambiar(); document.addEventListener('visibilitychange', cambiar); }
    return () => { a?.(); b?.(); sub.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', cambiar); };
  }, [nav]);
  useEffect(() => {
    ++generacion.current;
    setDatos(null);
    if (!activo) return;
    const desconectar = hogarRepository.conectar(orden, d => { ++lecturas.current; setDatos(d); setAhora(Date.now()); }, texto => {
      setEstado(texto);
      // "Sin señal reciente" es un snapshot válido: el cliente puede seguir compartiendo
      // aunque no exista GPS técnico. Solo una interrupción invalida ambas posiciones.
      if (texto !== 'En vivo' && texto !== 'Sin señal reciente') {
        ++lecturas.current;
        setDatos(d => d ? { ...d, vigente: false, clienteVigente: false } : d);
      }
    });
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => { ++generacion.current; desconectar(); clearInterval(t); };
  }, [activo, orden]);
  async function actualizar() {
    if (!activo || consulta.current) return;
    const turno = generacion.current;
    const lectura = lecturas.current;
    consulta.current = true; setConsultando(true);
    try {
      const d = await hogarRepository.seguimiento(orden);
      if (turno === generacion.current && lectura === lecturas.current) {
        setDatos(d); setAhora(Date.now()); setEstado('Consulta puntual actualizada');
      }
    } catch (e) {
      if (turno === generacion.current && lectura === lecturas.current) {
        setDatos(null); setEstado(e instanceof Error ? e.message : 'No pudimos actualizar la posición.');
      }
    } finally { consulta.current = false; setConsultando(false); }
  }
  const enTrayecto = activo && datos?.estado === 'en_camino';
  const posicion = enTrayecto && datos.vigente && posicionReciente(datos.posicion, ahora) ? datos.posicion : null;
  const cliente = enTrayecto && datos.clienteVigente && posicionReciente(datos.posicionCliente, ahora) ? datos.posicionCliente : null;
  return { datos: activo ? datos : null, posicion, cliente, activo, visible: visible && foco, estado, actualizar, consultando };
}
