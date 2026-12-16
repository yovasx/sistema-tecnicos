/** Calendario de Bolivia independiente de la zona del navegador. */
export function fechaBolivia(diasAntes = 0, ahora = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(ahora);
  const parte = (tipo: string) => partes.find(p => p.type === tipo)!.value;
  const fecha = new Date(`${parte('year')}-${parte('month')}-${parte('day')}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() - diasAntes);
  return fecha.toISOString().slice(0, 10);
}

export function fechaCalendarioValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor.startsWith('0000')) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return Number.isFinite(fecha.valueOf()) && fecha.toISOString().slice(0, 10) === valor;
}

/** Ambos extremos incluidos: del 1 al 1 es un día, no cero. */
export function rangoReporteValido(desde: string, hasta: string): boolean {
  if (!fechaCalendarioValida(desde) || !fechaCalendarioValida(hasta) || desde > hasta) return false;
  const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000 + 1;
  return dias <= 366;
}
