/** Fecha local AAAA-MM-DD (zona del móvil, que en la empresa es Europe/Madrid). */
export function diaLocal(d: Date = new Date()): string {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

export const mesLocal = (d: Date = new Date()) => diaLocal(d).slice(0, 7);

export function hhmm(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export function fechaLarga(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const t = new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function fechaCorta(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export function minutos(m: number): string {
  m = Math.max(0, Math.round(m));
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

export function diasHasta(iso: string | null): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d).getTime() - hoy.getTime()) / 86400000);
}

export const uuid = () => crypto.randomUUID();

/** Texto de error legible a partir de una respuesta de la API. */
export function textoError(e: any): string {
  const d = e?.error?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg).replace(/^Value error, /, '');
  if (e?.status === 0) return 'Sin conexión con el servidor';
  return 'Ha ocurrido un error. Inténtalo de nuevo.';
}

export const eur = (x: number | null | undefined) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Math.round((x ?? 0) * 100) / 100);

export function sumarDias(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return diaLocal(new Date(y, m - 1, d + n));
}

export function rangoMes(mes: string): [string, string] {
  const [y, m] = mes.split('-').map(Number);
  return [`${mes}-01`, diaLocal(new Date(y, m, 0))];
}

export function rutaTxt(x: { origen?: string | null; destino?: string | null }): string {
  if (x.origen && x.destino) return `${x.origen} a ${x.destino}`;
  return x.origen || x.destino || 'Sin lugar indicado';
}

/** Reduce una foto del móvil a JPEG de como mucho `lado` px: los albaranes caben en la cola sin conexión. */
export function comprimirImagen(f: File, lado = 1000, calidad = 0.65): Promise<string> {
  return new Promise((ok, mal) => {
    const url = URL.createObjectURL(f); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', calidad));
    };
    img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se ha podido leer la imagen')); };
    img.src = url;
  });
}

/** Concepto que sale en el albarán si no se escribe uno (igual que lo compone el servidor). */
export function conceptoAuto(x: { tipo: string; maquina?: string | null; ctr?: string | null; maq?: string | null; origen?: string | null; destino?: string | null },
                             fecha?: string | null, horas?: number | null): string {
  const tipos: Record<string, string> = { entrega: 'Entrega', recogida: 'Recogida', traslado: 'Traslado' };
  let t = `${tipos[x.tipo] ?? 'Servicio'} de ${x.maquina || 'maquinaria'}`;
  const mats = [x.ctr, x.maq].filter(Boolean).join(' y ');
  if (mats) t += ` (${mats})`;
  if (x.origen && x.destino) t += `, de ${x.origen} a ${x.destino}`;
  else if (x.origen || x.destino) t += x.origen ? `, en ${x.origen}` : `, a ${x.destino}`;
  if (fecha) { const [a, m, d] = fecha.split('-'); t += `, ${d}/${m}/${a}`; }
  if (horas) t += `, ${horas} h de espera`;
  return t;
}
