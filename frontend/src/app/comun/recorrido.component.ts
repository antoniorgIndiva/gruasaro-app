import { Component, computed, input, signal, viewChild } from '@angular/core';
import { MapaComponent, ParadaMapa, TrazoMapa } from './mapa.component';

export interface Recorrido {
  matricula: string;
  resumen: { km: number; inicio: number | null; fin: number | null; vel_max: number; marcha_s: number };
  paradas: { desde: number; hasta: number; segundos: number; lat: number; lon: number; motor_apagado: boolean; primera?: boolean; ultima?: boolean; albaran?: number }[];
  puntos: [number, number, number, number][];      // [hora, lat, lon, km/h]
  jornadas?: { conductor: string | null; inicio: string; fin: string | null; km_inicio: number; km_fin: number | null }[];
  albaranes?: { id: string; numero: number; hora: string | null; ts: number; cliente: string | null; conductor: string | null; origen: string | null; destino: string | null; km: number }[];
  tramo?: string; km_declarados?: number;
}

/** Colores por velocidad (camión: más de 90 km/h, el límite en autovía, se marca como exceso). */
export const TRAMOS_VELOCIDAD = [
  { hasta: 30, color: '#F08C00', texto: 'Menos de 30 km/h' },
  { hasta: 60, color: '#FAB005', texto: '30 a 60' },
  { hasta: 91, color: '#2F9E44', texto: '60 a 90' },
  { hasta: 999, color: '#E03131', texto: 'Más de 90 (límite de camión)' },
];
const colorVel = (v: number) => TRAMOS_VELOCIDAD.find(t => v < t.hasta)!.color;
const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const duracion = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };

@Component({
  selector: 'app-recorrido',
  imports: [MapaComponent],
  template: `
  @if (datos(); as d) {
    @if (!d.puntos.length) {
      <div class="mapa-vacio"><p><b>Sin recorrido.</b> Cartrack no tiene posiciones de {{ d.matricula }} en ese periodo: el camión no se movió o estuvo sin señal.</p></div>
    } @else {
      <div class="rec-datos">
        <div><b>{{ km(d.resumen.km) }} km</b><span>según Cartrack</span></div>
        <div><b>{{ hora(d.resumen.inicio) }} – {{ hora(d.resumen.fin) }}</b><span>primer y último movimiento</span></div>
        <div><b>{{ dur(d.resumen.marcha_s) }}</b><span>en marcha</span></div>
        <div><b>{{ paradasReales().length }}</b><span>{{ paradasReales().length === 1 ? 'parada' : 'paradas' }} de más de 3 min</span></div>
        <div [class.malo]="d.resumen.vel_max > 90"><b>{{ d.resumen.vel_max }} km/h</b><span>velocidad máxima</span></div>
        @if (d.km_declarados != null) {
          <div [class.malo]="difKm() > 15" [class.ok]="difKm() <= 15"><b>{{ km(d.km_declarados) }} km</b><span>apuntados en el albarán ({{ difKm() <= 15 ? 'cuadra' : 'no cuadra' }})</span></div>
        }
        @for (j of d.jornadas ?? []; track j.inicio) {
          @if (j.km_fin != null) { <div [class.malo]="Math.abs((j.km_fin - j.km_inicio) - d.resumen.km) > 15"><b>{{ km(j.km_fin - j.km_inicio) }} km</b><span>jornada de {{ j.conductor }} en la app</span></div> }
        }
      </div>
      @if (d.tramo) { <p class="nota">Trayecto {{ d.tramo }} hasta la firma del albarán.</p> }
      <div class="rec-cuerpo">
        <div class="rec-mapa">
          <app-mapa [trazos]="trazos()" [paradas]="marcas()" [seleccionado]="sel()" (elegir)="sel.set($event)" />
          <div class="rec-leyenda">@for (t of tramosVel; track t.color) { <span><i [style.background]="t.color"></i>{{ t.texto }}</span> }</div>
        </div>
        <ol class="rec-linea">
          <li class="rl-ini" (click)="sel.set('ini')" [class.sel]="sel() === 'ini'"><b>{{ hora(d.resumen.inicio) }}</b> Empieza a moverse</li>
          @for (p of paradasReales(); track p.desde; let i = $index) {
            <li (click)="sel.set('p' + i)" [class.sel]="sel() === 'p' + i" [class.alb]="p.albaran">
              <b>{{ hora(p.desde) }} – {{ hora(p.hasta) }}</b>
              <span>Parado {{ dur(p.segundos) }}{{ p.motor_apagado ? ', motor apagado' : '' }}</span>
              @if (p.albaran; as n) { <span class="rl-alb">Albarán {{ n }}{{ albaranTxt(n) }}</span> }
            </li>
          }
          <li class="rl-fin" (click)="sel.set('fin')" [class.sel]="sel() === 'fin'"><b>{{ hora(d.resumen.fin) }}</b> Último movimiento</li>
        </ol>
      </div>
    }
  }`,
})
export class RecorridoComponent {
  datos = input<Recorrido | null>(null);
  sel = signal<string | null>(null);
  mapa = viewChild(MapaComponent);
  tramosVel = TRAMOS_VELOCIDAD;
  Math = Math;
  hora = (t: number | null) => t ? hhmm(t) : '—';
  dur = duracion;
  km = (n: number) => (n ?? 0).toLocaleString('es-ES', { maximumFractionDigits: 1 });

  paradasReales = computed(() => (this.datos()?.paradas ?? []).filter(p => !p.primera && !p.ultima));
  difKm = computed(() => { const d = this.datos(); return d?.km_declarados != null ? Math.abs(d.km_declarados - d.resumen.km) : 0; });

  /** Tramos seguidos del mismo color de velocidad, unidos para que el mapa vaya ligero. */
  trazos = computed<TrazoMapa[]>(() => {
    const pts = this.datos()?.puntos ?? []; const out: TrazoMapa[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (b[0] - a[0] > 900) continue;                    // hueco de señal: no se une
      const c = colorVel(Math.max(a[3], b[3]));
      const u = out[out.length - 1];
      if (u && u.color === c && u.pts[u.pts.length - 1][0] === a[1] && u.pts[u.pts.length - 1][1] === a[2]) u.pts.push([b[1], b[2]]);
      else out.push({ color: c, pts: [[a[1], a[2]], [b[1], b[2]]] });
    }
    return out;
  });

  marcas = computed<ParadaMapa[]>(() => {
    const d = this.datos(); if (!d?.puntos.length) return [];
    const p0 = d.puntos[0], pn = d.puntos[d.puntos.length - 1];
    const out: ParadaMapa[] = [{ id: 'ini', lat: p0[1], lon: p0[2], tipo: 'inicio', texto: `Salida ${hhmm(p0[0])}`, titulo: 'Primer movimiento' }];
    this.paradasReales().forEach((p, i) => out.push({ id: 'p' + i, lat: p.lat, lon: p.lon,
      tipo: p.albaran ? 'albaran' : p.segundos < 900 && this.sel() !== 'p' + i ? 'corta' : 'parada',   // las cortas, solo un punto
      texto: p.albaran ? `Alb. ${p.albaran} · ${hhmm(p.desde)}` : p.segundos < 900 && this.sel() !== 'p' + i ? '' : `${hhmm(p.desde)} · ${duracion(p.segundos)}`,
      titulo: `Parado de ${hhmm(p.desde)} a ${hhmm(p.hasta)} (${duracion(p.segundos)})` }));
    out.push({ id: 'fin', lat: pn[1], lon: pn[2], tipo: 'fin', texto: `Fin ${hhmm(pn[0])}`, titulo: 'Último movimiento' });
    return out;
  });

  albaranTxt(n: number) {
    const a = this.datos()?.albaranes?.find(x => x.numero === n);
    return a ? ` · ${a.cliente ?? ''}${a.conductor ? ', ' + a.conductor : ''}` : '';
  }

}
