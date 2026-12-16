import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { useAvisoSalida } from './useAvisoSalida';

const Contexto = createContext({
  sucio: false, ocupado: false,
  definir: (_id: symbol, _sucio: boolean, _ocupado: boolean) => {},
  retirar: (_id: symbol) => {},
});
export function CambiosAdminProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState({ sucio: false, ocupado: false });
  const editores = useRef(new Map<symbol, { sucio: boolean; ocupado: boolean }>());
  const publicar = useCallback(() => {
    const valores = [...editores.current.values()];
    setEstado({ sucio: valores.some(e => e.sucio), ocupado: valores.some(e => e.ocupado) });
  }, []);
  const definir = useCallback((id: symbol, sucio: boolean, ocupado: boolean) => {
    editores.current.set(id, { sucio, ocupado }); publicar();
  }, [publicar]);
  const retirar = useCallback((id: symbol) => { editores.current.delete(id); publicar(); }, [publicar]);
  return <Contexto.Provider value={{ ...estado, definir, retirar }}>
    {children}
  </Contexto.Provider>;
}
export function useCambiosAdmin() { return useContext(Contexto); }
/** Protege navegación del shell y recarga/cierre del navegador, sin persistir datos. */
export function useCambiosSinGuardar(sucio: boolean, ocupado = false) {
  const { definir, retirar } = useCambiosAdmin();
  const id = useRef(Symbol('editor'));
  useEffect(() => {
    definir(id.current, sucio, ocupado);
    return () => retirar(id.current);
  }, [sucio, ocupado, definir, retirar]);
  useAvisoSalida(sucio || ocupado);
}
