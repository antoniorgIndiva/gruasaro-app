import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { DatosService } from './datos.service';
import { EstadoFichaje, Fichaje, Jornada, MesFichajes, TipoFichaje, Vehiculo } from './modelos';
import { SincroService } from './sincro.service';
import { diaLocal, mesLocal, uuid } from './util';

const SIGUIENTE: Record<EstadoFichaje, TipoFichaje[]> = {
  fuera: ['entrada'], trabajando: ['pausa', 'salida'], pausa: ['reanudar', 'salida'],
};
const TRAS: Record<TipoFichaje, EstadoFichaje> = { entrada: 'trabajando', reanudar: 'trabajando', pausa: 'pausa', salida: 'fuera' };

export interface UltimoKm { km: number | null; fecha: string | null; conductor: string | null; fuente?: 'cartrack' | 'cierre' | null; }

/**
 * Fichajes y jornada del día del usuario. Funciona igual con y sin cobertura:
 * mezcla lo que dice el servidor con lo que aún está pendiente de enviar en el móvil.
 */
@Injectable({ providedIn: 'root' })
export class TrabajoService {
  private datos = inject(DatosService);
  private sincro = inject(SincroService);
  private auth = inject(AuthService);

  readonly fichajes = signal<Fichaje[]>([]);
  readonly jornada = signal<Jornada | null>(null);
  readonly vehiculos = signal<Vehiculo[]>([]);
  readonly copia = signal(false);
  private reloj = signal(Date.now());

  readonly estado = computed<{ estado: EstadoFichaje; desde: string | null }>(() => {
    const v = this.fichajes().filter(f => !f.anulado && f.tipo !== 'anulacion');
    const u = v[v.length - 1];
    return u ? { estado: TRAS[u.tipo as TipoFichaje], desde: u.ts } : { estado: 'fuera', desde: null };
  });
  readonly posibles = computed(() => SIGUIENTE[this.estado().estado]);
  readonly minutosHoy = computed(() => calcularMinutos(this.fichajes(), this.reloj()));

  constructor() {
    setInterval(() => this.reloj.set(Date.now()), 30_000);
    this.sincro.enviado.subscribe(() => this.cargar());
  }

  private get uid() { return this.auth.usuario()?.id ?? ''; }

  async cargar() {
    if (!this.uid) return;
    const hoy = diaLocal();
    let copia = false;
    try {
      const r = await this.datos.obtener<MesFichajes>(`/api/fichajes/mes?mes=${mesLocal()}`, `mes:${this.uid}:${mesLocal()}`);
      copia ||= r.copia;
      const delServidor = r.datos.dias.find(d => d.fecha === hoy)?.fichajes ?? [];
      const pendientes = (await this.sincro.pendientesDe('/api/fichajes'))
        .map(e => ({ ...(e.cuerpo as Fichaje), pendiente: true }))
        .filter(f => diaLocal(new Date(f.ts)) === hoy && !delServidor.some(s => s.id === f.id));
      this.fichajes.set([...delServidor, ...pendientes].sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime()));
    } catch { /* sin datos todavía */ }

    try {
      const v = await this.datos.obtener<Vehiculo[]>('/api/vehiculos', 'vehiculos');
      copia ||= v.copia;
      this.vehiculos.set(v.datos.filter(x => x.activo));
    } catch { /* idem */ }

    // Jornada abierta: la del servidor, salvo que en el móvil haya una apertura o un cierre sin enviar.
    let j: Jornada | null = null;
    try {
      const r = await this.datos.obtener<Jornada | null>('/api/jornadas/abierta', `jornada:${this.uid}`);
      copia ||= r.copia; j = r.datos;
    } catch { /* idem */ }
    for (const e of await this.sincro.pendientesDe('/api/jornadas')) {
      if (e.url === '/api/jornadas') j = { ...(e.cuerpo as Jornada), fin: null, km_fin: null, pendiente: true };
      else if (j && e.url === `/api/jornadas/${j.id}/cerrar`) j = null;
    }
    this.jornada.set(j);
    this.copia.set(copia);
  }

  async fichar(tipo: TipoFichaje) {
    if (!this.posibles().includes(tipo)) throw new Error('Ese fichaje no toca ahora');
    const f: Fichaje = { id: uuid(), tipo, ts: new Date().toISOString() };
    await this.sincro.registrar({ id: f.id, metodo: 'POST', url: '/api/fichajes', cuerpo: f, descripcion: `Fichaje: ${tipo}` });
    this.fichajes.update(l => [...l, { ...f, pendiente: true }]);
  }

  async ultimoKm(vehiculoId: string): Promise<UltimoKm | null> {
    try { return (await this.datos.obtener<UltimoKm>(`/api/vehiculos/${vehiculoId}/ultimo-km`, `km:${vehiculoId}`)).datos; }
    catch { return null; }
  }

  async empezarJornada(vehiculoId: string, km: number, ficharEntrada: boolean) {
    const j: Jornada = { id: uuid(), vehiculo_id: vehiculoId, inicio: new Date().toISOString(), km_inicio: km, fin: null, km_fin: null };
    await this.sincro.registrar({ id: j.id, metodo: 'POST', url: '/api/jornadas',
      cuerpo: { id: j.id, vehiculo_id: j.vehiculo_id, inicio: j.inicio, km_inicio: j.km_inicio }, descripcion: 'Inicio de jornada' });
    this.jornada.set({ ...j, pendiente: true });
    if (ficharEntrada && this.estado().estado === 'fuera') await this.fichar('entrada');
  }

  async cerrarJornada(datos: { km_fin: number; gasoil: number; peajes: number; observaciones: string }, ficharSalida: boolean) {
    const j = this.jornada();
    if (!j) return;
    if (datos.km_fin < j.km_inicio) throw new Error('Los km de llegada no pueden ser menos que los de salida');
    await this.sincro.registrar({ id: `${j.id}:cerrar`, metodo: 'POST', url: `/api/jornadas/${j.id}/cerrar`,
      cuerpo: { ...datos, fin: new Date().toISOString() }, descripcion: 'Cierre de jornada' });
    // Lo próximo que se proponga como km de salida de ese camión será este cierre.
    await this.datos.guardarCopia(`km:${j.vehiculo_id}`, { km: datos.km_fin, fecha: diaLocal(), conductor: this.auth.usuario()?.nombre ?? null });
    this.jornada.set(null);
    if (ficharSalida && this.estado().estado !== 'fuera') await this.fichar('salida');
  }
}

/** Minutos trabajados en el día a partir de los fichajes (las pausas no cuentan). */
export function calcularMinutos(fichajes: Fichaje[], ahora = Date.now()): number {
  let trab = 0; let abierto: number | null = null;
  for (const f of fichajes) {
    if (f.anulado || f.tipo === 'anulacion') continue;
    const t = new Date(f.ts).getTime();
    if (f.tipo === 'entrada' || f.tipo === 'reanudar') abierto = t;
    else if (abierto !== null) { trab += t - abierto; abierto = null; }
  }
  if (abierto !== null) trab += ahora - abierto;
  return Math.floor(trab / 60000);
}
