import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { backofficeRepository } from '../../infrastructure/di';
import { useResponsive } from '../../theme/responsive';
import { Aviso } from '../../ui/Aviso';
import { BotonPrimario } from '../../ui/BotonPrimario';
import { CampoTexto } from '../../ui/CampoTexto';
import { Encabezado } from '../../ui/Encabezado';
import { Tarjeta } from '../../ui/Tarjeta';
import { Texto } from '../../ui/Texto';
import { fechaBolivia, rangoReporteValido } from '../../domain/fechasBolivia';

export function ReportesAdminScreen() {
  const { esDesktop } = useResponsive();
  const [desde, setDesde] = useState(() => fechaBolivia(30));
  const [hasta, setHasta] = useState(() => fechaBolivia());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [descargado, setDescargado] = useState(false);
  const [password, setPassword] = useState('');
  const [respaldo, setRespaldo] = useState(false);
  const [errorRespaldo, setErrorRespaldo] = useState('');
  const [respaldoDescargado, setRespaldoDescargado] = useState(false);

  if (!esDesktop) return <Aviso>El panel administrativo se usa desde el backoffice web.</Aviso>;

  const invalido = !rangoReporteValido(desde, hasta);

  async function descargar(formato: 'csv' | 'pdf' = 'csv') {
    if (ocupado || invalido) return;
    setOcupado(true);
    setError('');
    setDescargado(false);
    try {
      await backofficeRepository.descargarReporte(desde, hasta, formato);
      setDescargado(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos generar el reporte.');
    } finally {
      setOcupado(false);
    }
  }

  async function respaldar() {
    if (respaldo || !password) return;
    setRespaldo(true); setErrorRespaldo(''); setRespaldoDescargado(false);
    const clave = password;
    setPassword('');
    try {
      await backofficeRepository.descargarRespaldo(clave);
      setRespaldoDescargado(true);
    } catch (e) {
      setErrorRespaldo(e instanceof Error ? e.message : 'No pudimos generar el respaldo.');
    } finally { setRespaldo(false); }
  }

  return <View style={s.raiz}>
    <Encabezado titulo="Reportes y respaldos" subtitulo="Exporta órdenes registradas y descarga una copia privada de la base." />
    <Tarjeta relleno={20} style={{ gap: 16 }}>
      <Texto variante="subtitulo">Órdenes por fecha de creación</Texto>
      <Texto variante="caption">Incluye categoría, estado, urgencia, técnico asignado y el total de la última
        cotización aceptada. Las fechas se interpretan en horario de Bolivia y ambos días están incluidos.</Texto>
      <View style={s.fila}>
        <View style={s.campo}><CampoTexto etiqueta="Desde" value={desde} placeholder="AAAA-MM-DD" maxLength={10}
          onChangeText={setDesde} /></View>
        <View style={s.campo}><CampoTexto etiqueta="Hasta" value={hasta} placeholder="AAAA-MM-DD" maxLength={10}
          onChangeText={setHasta} /></View>
      </View>
      {invalido ? <Aviso tono="advertencia">Escribe fechas válidas con formato AAAA-MM-DD y un rango de hasta
        366 días.</Aviso> : null}
      {error ? <Aviso tono="peligro">{error}</Aviso> : null}
      {descargado ? <Aviso tono="exito">El reporte se descargó en tu navegador.</Aviso> : null}
      <BotonPrimario titulo="Descargar reporte CSV" cargando={ocupado} deshabilitado={invalido}
        onPress={() => void descargar()} />
      <BotonPrimario titulo="Descargar resumen PDF" variante="secundario"
        deshabilitado={invalido || ocupado} onPress={() => void descargar('pdf')} />
    </Tarjeta>
    <Texto variante="caption">El reporte no contiene direcciones, teléfonos ni documentos. Los importes
      corresponden a cotizaciones aceptadas, no a cobros confirmados.</Texto>
    <Tarjeta relleno={20} style={{ gap: 16 }}>
      <Texto variante="subtitulo">Copia de seguridad de la base de datos</Texto>
      <Aviso tono="advertencia">El archivo contiene datos privados, hashes de contraseñas e información
        de cuentas. Guárdalo en un lugar protegido y no lo compartas. No incluye documentos ni fotos
        del volumen de archivos; respáldalos por separado.</Aviso>
      <Texto variante="caption">Descarga lógica PostgreSQL, máximo 64 MB y 90 segundos de generación.
        Una solicitud por minuto. La descarga no modifica ni restaura datos.</Texto>
      <CampoTexto etiqueta="Contraseña administrativa actual" value={password}
        onChangeText={setPassword} secureTextEntry maxLength={72} />
      {errorRespaldo ? <Aviso tono="peligro">{errorRespaldo}</Aviso> : null}
      {respaldoDescargado ? <Aviso tono="exito">El respaldo se descargó. Conserva también una copia de los documentos.</Aviso> : null}
      <BotonPrimario titulo="Confirmar y descargar respaldo" cargando={respaldo}
        deshabilitado={!password || respaldo} onPress={() => void respaldar()} />
    </Tarjeta>
  </View>;
}

const s = StyleSheet.create({
  raiz: { gap: 24 },
  fila: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  campo: { flex: 1, minWidth: 220 },
});
