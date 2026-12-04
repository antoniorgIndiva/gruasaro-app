import { Component, computed, inject, input, output, signal, effect } from '@angular/core';
import { DatosService } from '../core/datos.service';
import { eur, mesLocal } from '../core/util';

interface MesBen { mes: string; ingresos: number; gastos: number; beneficio: number; margen: number | null; }
interface Beneficios {
  mes: string; serie: MesBen[]; actual: MesBen; anterior: MesBen | null;
  por_camion: { vehiculo_id: string | null; nombre: string; portes: number; ingresos: number; gastos: number; beneficio: number }[];
  gastos_por_tipo: { categoria: string; importe: number }[];
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const W = 760, H = 270, IZQ = 62, DER = 14, ARR = 16, ABA = 34;

/** Ingresos frente a gastos: indicadores del mes, gráfico de 12 meses, beneficio por camión y gastos por tipo. */
@Component({
  selector: 'app-beneficios',
  template: `
  @if (d(); as d) {
    <section class="panel ben">
      <div class="panel-cab"><h2>Ingresos y gastos</h2><span class="nota">{{ enCurso() ? 'Mes en curso, hasta hoy · ' : '' }}sin IVA</span></div>
      <div class="ben-kpis">
        <div><span>Ingresos</span><b>{{ eur(d.actual.ingresos) }}</b>@if (d.anterior) { <small [class.sube]="dif('ingresos') >= 0" [class.baja]="dif('ingresos') < 0">{{ flecha('ingresos') }}</small> }</div>
        <div><span>Gastos</span><b>{{ eur(d.actual.gastos) }}</b>@if (d.anterior) { <small [class.baja]="dif('gastos') > 0" [class.sube]="dif('gastos') <= 0">{{ flecha('gastos') }}</small> }</div>
        <div class="ben-total" [class.neg]="d.actual.beneficio < 0"><span>Beneficio</span><b>{{ eur(d.actual.beneficio) }}</b>@if (d.anterior) { <small [class.sube]="dif('beneficio') >= 0" [class.baja]="dif('beneficio') < 0">{{ flecha('beneficio') }}</small> }</div>
        <div><span>Margen</span><b>{{ d.actual.margen == null ? '—' : d.actual.margen.toLocaleString('es-ES') + ' %' }}</b><small>de cada 100 € de portes</small></div>
      </div>

      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="ben-graf" role="img" [attr.aria-label]="'Ingresos y gastos de los últimos ' + d.serie.length + ' meses'">
        @for (t of ejeY(); track t.v) {
          <line [attr.x1]="IZQ" [attr.x2]="W - DER" [attr.y1]="t.y" [attr.y2]="t.y" class="g-rej" [class.cero]="t.v === 0" />
          <text [attr.x]="IZQ - 8" [attr.y]="t.y + 4" text-anchor="end" class="g-txt">{{ t.txt }}</text>
        }
        @for (b of barras(); track b.mes) {
          <g class="g-mes" [class.sel]="b.mes === mes()" (click)="elegir.emit(b.mes)">
            <rect [attr.x]="b.x - 3" [attr.y]="ARR" [attr.width]="b.ancho * 2 + 10" [attr.height]="H - ARR - ABA" class="g-fondo" />
            <rect [attr.x]="b.x" [attr.y]="b.yi" [attr.width]="b.ancho" [attr.height]="b.hi" rx="3" class="g-ing"><title>{{ b.titulo }}</title></rect>
            <rect [attr.x]="b.x + b.ancho + 4" [attr.y]="b.yg" [attr.width]="b.ancho" [attr.height]="b.hg" rx="3" class="g-gas"><title>{{ b.titulo }}</title></rect>
            <text [attr.x]="b.x + b.ancho + 2" [attr.y]="H - 12" text-anchor="middle" class="g-txt g-mes-txt">{{ b.etq }}</text>
          </g>
        }
        <polyline [attr.points]="linea()" class="g-ben" />
        @for (b of barras(); track b.mes) { <circle [attr.cx]="b.x + b.ancho + 2" [attr.cy]="b.yb" r="4" class="g-ben-p" [class.neg]="b.ben < 0"><title>{{ b.titulo }}</title></circle> }
      </svg>
      <div class="ben-leyenda"><span><i class="l-ing"></i>Ingresos (portes)</span><span><i class="l-gas"></i>Gastos</span><span><i class="l-ben"></i>Beneficio</span><span class="nota">Pulsa un mes para verlo</span></div>

      <div class="ben-cols">
        <div>
          <h3>Por camión</h3>
          <table class="tabla">
            <thead><tr><th>Camión</th><th class="der">Portes</th><th class="der">Ingresos</th><th class="der">Gastos</th><th class="der">Beneficio</th></tr></thead>
            <tbody>@for (c of d.por_camion; track c.nombre) {
              <tr><td class="ancha"><b>{{ c.nombre }}</b></td><td class="der num">{{ c.portes }}</td><td class="der num">{{ eur(c.ingresos) }}</td>
                <td class="der num">{{ eur(c.gastos) }}</td><td class="der num"><b [class.rojo]="c.beneficio < 0" [class.verde]="c.beneficio > 0">{{ eur(c.beneficio) }}</b></td></tr>
            } @empty { <tr><td colspan="5" class="nota">Sin movimientos este mes.</td></tr> }</tbody>
          </table>
        </div>
        <div>
          <h3>Gastos por tipo</h3>
          @for (g of d.gastos_por_tipo; track g.categoria) {
            <div class="ben-tipo"><div class="fila entre" style="margin:0"><span>{{ g.categoria }}</span><b class="num">{{ eur(g.importe) }}</b></div>
              <div class="barra"><i [style.width.%]="maxTipo() ? 100 * g.importe / maxTipo() : 0"></i></div></div>
          } @empty { <p class="nota">No hay gastos este mes.</p> }
        </div>
      </div>
      <p class="nota">Ingresos: importe de los portes hechos en el mes (albaranes, sin IVA), estén o no facturados. Gastos: lo apuntado en Gastos
        más el gasoil y los peajes de las jornadas, quitado el IVA. Los gastos sin camión cuentan como generales.</p>
    </section>
  } @else if (error()) { <p class="nota">{{ error() }}</p> }`,
})
export class BeneficiosComponent {
  private datos = inject(DatosService);
  mes = input.required<string>();
  elegir = output<string>();
  d = signal<Beneficios | null>(null);
  error = signal('');
  eur = eur; W = W; H = H; IZQ = IZQ; DER = DER; ARR = ARR; ABA = ABA;

  constructor() { effect(() => { this.cargar(this.mes()); }); }

  async cargar(mes: string) {
    try { this.d.set((await this.datos.obtener<Beneficios>(`/api/resumen/beneficios?mes=${mes}&meses=12`, `beneficios:${mes}`)).datos); this.error.set(''); }
    catch { this.error.set('No se han podido cargar los ingresos y gastos.'); }
  }

  /** Los meses sin ningún movimiento al principio no se dibujan (antes de empezar a usar la app). */
  serie = computed(() => {
    const s = this.d()?.serie ?? [];
    const i = s.findIndex(m => m.ingresos || m.gastos);
    return i < 0 ? s.slice(-3) : s.slice(Math.min(i, Math.max(0, s.length - 3)));
  });
  enCurso = computed(() => this.mes() === mesLocal());

  private escala = computed(() => {
    const s = this.serie();
    const max = Math.max(1, ...s.flatMap(m => [m.ingresos, m.gastos, m.beneficio]));
    const min = Math.min(0, ...s.map(m => m.beneficio));
    const paso = this.paso(max - min);
    const arriba = Math.ceil(max / paso) * paso, abajo = Math.floor(min / paso) * paso;
    const y = (v: number) => ARR + (arriba - v) / (arriba - abajo) * (H - ARR - ABA);
    return { y, arriba, abajo, paso };
  });

  private paso(rango: number) {
    const bruto = rango / 4, p = Math.pow(10, Math.floor(Math.log10(bruto)));
    return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= bruto) ?? bruto;
  }

  ejeY = computed(() => {
    const { y, arriba, abajo, paso } = this.escala(); const out = [];
    for (let v = abajo; v <= arriba + 0.001; v += paso)
      out.push({ v, y: y(v), txt: Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} mil` : `${Math.round(v)}` });
    return out;
  });

  barras = computed(() => {
    const s = this.serie(); const { y } = this.escala();
    const hueco = (W - IZQ - DER) / Math.max(1, s.length), ancho = Math.max(4, Math.min(22, hueco / 2 - 6));
    return s.map((m, i) => {
      const x = IZQ + i * hueco + (hueco - (ancho * 2 + 4)) / 2;
      const [a, mm] = m.mes.split('-').map(Number);
      return { mes: m.mes, x, ancho, yi: y(m.ingresos), hi: Math.max(0, y(0) - y(m.ingresos)), yg: y(m.gastos), hg: Math.max(0, y(0) - y(m.gastos)),
        yb: y(m.beneficio), ben: m.beneficio, etq: MESES[mm - 1] + (mm === 1 || i === 0 ? ` ${String(a).slice(2)}` : ''),
        titulo: `${MESES[mm - 1]} ${a}: ingresos ${eur(m.ingresos)}, gastos ${eur(m.gastos)}, beneficio ${eur(m.beneficio)}` };
    });
  });
  linea = computed(() => this.barras().map(b => `${b.x + b.ancho + 2},${b.yb}`).join(' '));
  maxTipo = computed(() => Math.max(0, ...(this.d()?.gastos_por_tipo ?? []).map(g => g.importe)));

  dif(k: 'ingresos' | 'gastos' | 'beneficio') { const d = this.d()!; return d.actual[k] - (d.anterior?.[k] ?? 0); }
  flecha(k: 'ingresos' | 'gastos' | 'beneficio') {
    const d = this.d()!, a = d.anterior?.[k] ?? 0, dif = this.dif(k);
    const pct = a ? Math.round(100 * dif / Math.abs(a)) : null;
    return `${dif >= 0 ? '▲' : '▼'} ${eur(Math.abs(dif))}${pct != null ? ` (${Math.abs(pct)} %)` : ''} frente al mes anterior${this.enCurso() ? ' completo' : ''}`;
  }
}
