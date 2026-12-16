import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { perfilRepository } from '../../infrastructure/di';
import { useSesion } from '../../session/SesionProvider';
import { useCambiosSinGuardar } from '../../ui/admin/CambiosAdmin';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { CampoTexto } from '../../ui/CampoTexto';

export function CambioCorreo({ onEdicion, bloqueado = false }: { onEdicion: (activa: boolean) => void; bloqueado?: boolean }) {
  const { cerrarSesion } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [nuevo, setNuevo] = useState('');
  const [password, setPassword] = useState('');
  const [solicitud, setSolicitud] = useState('');
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const bloqueo = useRef(false);
  useCambiosSinGuardar(abierto, ocupado);
  useEffect(() => { onEdicion(abierto || ocupado); return () => onEdicion(false); }, [abierto, ocupado, onEdicion]);
  async function ejecutar() {
    if (bloqueo.current || bloqueado) return;
    bloqueo.current = true; setOcupado(true); setError('');
    try {
      if (solicitud) {
        await perfilRepository.confirmarCambioCorreo(solicitud, codigo);
        await cerrarSesion();
      } else {
        setSolicitud(await perfilRepository.solicitarCambioCorreo(nuevo.trim(), password));
        setPassword('');
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'No pudimos verificar el correo.'); }
    finally { bloqueo.current = false; setOcupado(false); }
  }
  return <View style={{ gap: 10 }}>
    <BotonPrimario titulo="Cambiar mi correo de acceso" variante="secundario" deshabilitado={ocupado || bloqueado}
      onPress={() => setAbierto(true)} />
    {abierto ? <>
      <Aviso>Verificaremos el correo nuevo antes de reemplazar el anterior. Al confirmar se cerrarán todas tus sesiones.
        En la demostración local, consulta el código en Mailpit.</Aviso>
      {error ? <Aviso tono="peligro">{error}</Aviso> : null}
      {!solicitud ? <>
        <CampoTexto etiqueta="Nuevo correo de acceso" value={nuevo} onChangeText={setNuevo} autoCapitalize="none"
          keyboardType="email-address" maxLength={150} editable={!ocupado} />
        <CampoTexto etiqueta="Contraseña actual para cambiar correo" value={password} onChangeText={setPassword} secureTextEntry editable={!ocupado} />
      </> : <>
        <Aviso titulo="Verificación enviada">Revisa {nuevo}. Ingresa las seis cifras; el código vence en diez minutos.</Aviso>
        <CampoTexto etiqueta="Código de verificación del nuevo correo" value={codigo}
          onChangeText={v => setCodigo(v.replace(/\D/g,''))} keyboardType="number-pad" maxLength={6} editable={!ocupado} />
      </>}
      <BotonPrimario titulo={solicitud ? 'Confirmar nuevo correo y cerrar sesiones' : 'Enviar verificación de nuevo correo'}
        cargando={ocupado} deshabilitado={bloqueado || (solicitud ? codigo.length !== 6 : !nuevo.trim() || !password)}
        onPress={() => void ejecutar()} />
      <BotonPrimario titulo="Cancelar cambio de correo" variante="secundario" deshabilitado={ocupado}
        onPress={() => { setAbierto(false); setPassword(''); setCodigo(''); setSolicitud(''); setError(''); }} />
    </> : null}
  </View>;
}
