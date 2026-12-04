import { Component, ElementRef, OnDestroy, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { DatosService } from '../core/datos.service';
import { eur, mesLocal } from '../core/util';

interface MesBen { mes: string; ingresos: number | null; gastos: number | null; beneficio: number | null; ingresos_con_iva?: number | null; gastos_con_iva?: number | null; }
interface Beneficios {
  mes: string; serie: MesBen[]; actual: MesBen; anterior: MesBen | null;
  por_camion: { vehiculo_id: string | null; nombre: string; portes: number; ingresos: number; gastos: number; beneficio: number }[];
  gastos_por_tipo: { categoria: string; importe: number }[];
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Ingresos frente a gastos: indicadores del mes, gráfico de enero a diciembre (ApexCharts), beneficio por camión y gastos por tipo. */
@Component({
  selector: 'app-beneficios',
  template: `
  @if (d(); as d) {
    <section class="panel ben">
      <div class="panel-cab"><h2>Ingresos y gastos</h2><span class="nota">{{ anual() ? 'Año ' + anio() + (enCurso() ? ', hasta hoy' : '') + ' · ' : enCurso() ? 'Mes en curso, hasta hoy · ' : '' }}sin IVA</span></div>
      <div class="ben-kpis">
        <div><span>Ingresos sin IVA</span><b>{{ eur(d.actual.ingresos ?? 0) }}</b><small class="con-iva">Con IVA: {{ eur(d.actual.ingresos_con_iva ?? 0) }}</small>@if (d.anterior) { <small [class.sube]="dif('ingresos') >= 0" [class.baja]="dif('ingresos') < 0">{{ flecha('ingresos') }}</small> }</div>
        <div><span>Gastos sin IVA</span><b>{{ eur(d.actual.gastos ?? 0) }}</b><small class="con-iva">Con IVA: {{ eur(d.actual.gastos_con_iva ?? 0) }} (lo que sale en Gastos)</small>@if (d.anterior) { <small [class.baja]="dif('gastos') > 0" [class.sube]="dif('gastos') <= 0">{{ flecha('gastos') }}</small> }</div>
        <div class="ben-total" [class.neg]="(d.actual.beneficio ?? 0) < 0"><span>Beneficio</span><b>{{ eur(d.actual.beneficio ?? 0) }}</b>@if (d.anterior) { <small [class.sube]="dif('beneficio') >= 0" [class.baja]="dif('beneficio') < 0">{{ flecha('beneficio') }}</small> }</div>
      </div>

      <div class="fila entre ben-graf-cab"><h3>{{ anio() }} mes a mes</h3><span class="nota">Pulsa un mes para ver su detalle</span></div>
      <div #grafico class="ben-graf" role="img" [attr.aria-label]="'Ingresos, gastos y beneficio de cada mes de ' + anio()"></div>

      <div class="ben-cols">
        <div>
          <h3>Por camión</h3>
          <table class="tabla">
            <thead><tr><th>Camión</th><th class="der">Portes</th><th class="der">Ingresos</th><th class="der">Gastos</th><th class="der">Beneficio</th></tr></thead>
            <tbody>@for (c of d.por_camion; track c.nombre) {
              <tr><td class="ancha"><b>{{ c.nombre }}</b></td><td class="der num">{{ c.portes }}</td><td class="der num">{{ eur(c.ingresos) }}</td>
                <td class="der num">{{ eur(c.gastos) }}</td><td class="der num"><b [class.rojo]="c.beneficio < 0" [class.verde]="c.beneficio > 0">{{ eur(c.beneficio) }}</b></td></tr>
            } @empty { <tr><td colspan="5" class="nota">Sin movimientos {{ anual() ? 'este año' : 'este mes' }}.</td></tr> }</tbody>
          </table>
        </div>
        <div>
          <h3>Gastos por tipo</h3>
          @for (g of d.gastos_por_tipo; track g.categoria) {
            <div class="ben-tipo"><div class="fila entre" style="margin:0"><span>{{ g.categoria }}</span><b class="num">{{ eur(g.importe) }}</b></div>
              <div class="barra"><i [style.width.%]="maxTipo() ? 100 * g.importe / maxTipo() : 0"></i></div></div>
          } @empty { <p class="nota">No hay gastos {{ anual() ? 'este año' : 'este mes' }}.</p> }
        </div>
      </div>
      <p class="nota">Todo sin IVA, porque el IVA no es ni ingreso ni gasto: el que cobras en las facturas se paga a Hacienda y el de los gastos se descuenta.
        <b>Ingresos</b>: portes hechos en el mes (por la fecha del porte), estén o no facturados; por eso no coincide con las facturas emitidas en el mes, que van con IVA y pueden llevar portes de otros meses.
        <b>Gastos</b>: lo apuntado en Gastos (que se ve con IVA), quitado el IVA. Los gastos sin camión cuentan como generales.</p>
    </section>
  } @else if (error()) { <p class="nota">{{ error() }}</p> }`,
})
export class BeneficiosComponent implements OnDestroy {
  private datos = inject(DatosService);
  mes = input.required<string>();
  elegir = output<string>();
  d = signal<Beneficios | null>(null);
  error = signal('');
  eur = eur;
  private contenedor = viewChild<ElementRef<HTMLElement>>('grafico');
  private grafico: any = null;
  private dibujando = 0;

  constructor() {
    effect(() => { this.cargar(this.mes()); });
    effect(() => { const el = this.contenedor()?.nativeElement, d = this.d(); if (el && d) this.dibujar(el, d); });
  }

  ngOnDestroy() { this.grafico?.destroy(); this.grafico = null; }

  async cargar(mes: string) {
    try { this.d.set((await this.datos.obtener<Beneficios>(`/api/resumen/beneficios?mes=${mes}`, `beneficios:${mes}`)).datos); this.error.set(''); }
    catch { this.error.set('No se han podido cargar los ingresos y gastos.'); }
  }

  anio = computed(() => this.mes().slice(0, 4));
  /** mes() con solo el año (AAAA): vista anual. */
  anual = computed(() => this.mes().length === 4);
  enCurso = computed(() => this.anual() ? this.anio() === mesLocal().slice(0, 4) : this.mes() === mesLocal());
  maxTipo = computed(() => Math.max(0, ...(this.d()?.gastos_por_tipo ?? []).map(g => g.importe)));

  /** Gráfico de ApexCharts: barras de ingresos y gastos y línea de beneficio, de enero a diciembre. El mes elegido va en color fuerte. */
  private async dibujar(el: HTMLElement, d: Beneficios) {
    const turno = ++this.dibujando;
    const ApexCharts = (await import('apexcharts')).default;
    if (turno !== this.dibujando) return;
    const css = getComputedStyle(document.documentElement), v = (n: string, def: string) => css.getPropertyValue(n).trim() || def;
    const sel = d.serie.findIndex(m => m.mes === this.mes());
    const tenue = (color: string) => ({ dataPointIndex }: { dataPointIndex: number }) => sel < 0 || dataPointIndex === sel ? color : color + '66';
    const corto = (n: number) => Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} mil €` : `${Math.round(n)} €`;
    const irA = (i: number) => { if (i >= 0 && i < 12 && d.serie[i].ingresos != null) this.elegir.emit(d.serie[i].mes); };
    const opciones = {
      chart: {
        type: 'line', height: 320, fontFamily: 'inherit', foreColor: v('--apagado', '#566570'), toolbar: { show: false }, zoom: { enabled: false },
        animations: { speed: 350 }, parentHeightOffset: 0,
        events: {
          dataPointSelection: (_e: unknown, _c: unknown, cfg: { dataPointIndex: number }) => irA(cfg.dataPointIndex),
          markerClick: (_e: unknown, _c: unknown, cfg: { dataPointIndex: number }) => irA(cfg.dataPointIndex),
          xAxisLabelClick: (_e: unknown, _c: unknown, cfg: { labelIndex: number }) => irA(cfg.labelIndex),
        },
      },
      series: [
        { name: 'Ingresos (portes)', type: 'column', data: d.serie.map(m => m.ingresos) },
        { name: 'Gastos', type: 'column', data: d.serie.map(m => m.gastos) },
        { name: 'Beneficio', type: 'line', data: d.serie.map(m => m.beneficio) },
      ],
      colors: [tenue('#2638B0'), tenue('#F08C00'), '#2B8A3E'],
      plotOptions: { bar: { columnWidth: '62%', borderRadius: 4, borderRadiusApplication: 'end' } },
      stroke: { width: [0, 0, 3], curve: 'monotoneCubic' },
      markers: { size: [0, 0, 5], strokeWidth: 2, strokeColors: '#2B8A3E', colors: [v('--superficie', '#fff')], hover: { size: 7 } },
      dataLabels: { enabled: false },
      xaxis: { categories: MESES, axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false } },
      yaxis: { labels: { formatter: corto }, forceNiceScale: true },
      grid: { borderColor: v('--linea', '#D2D9DB'), strokeDashArray: 3, padding: { left: 8, right: 8 } },
      legend: { position: 'top', horizontalAlign: 'left', fontSize: '13px', markers: { size: 6, shape: 'circle', fillColors: ['#2638B0', '#F08C00', '#2B8A3E'] }, itemMargin: { horizontal: 10 } },
      responsive: [{ breakpoint: 640, options: {
        chart: { height: 260 }, plotOptions: { bar: { columnWidth: '80%', borderRadius: 2 } }, markers: { size: [0, 0, 3] },
        xaxis: { labels: { formatter: (m: string) => m?.charAt(0) ?? '' } },
        yaxis: { labels: { formatter: (n: number) => Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}` } },
        legend: { fontSize: '12px', itemMargin: { horizontal: 6 } } } }],
      tooltip: { shared: true, intersect: false, theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
        x: { formatter: (_: unknown, o: { dataPointIndex: number }) => `${MESES_LARGOS[o.dataPointIndex]} ${this.anio()}` },
        y: { formatter: (n: number | null) => n == null ? 'Sin datos' : eur(n) } },
      states: { active: { filter: { type: 'none' } } },
      noData: { text: 'Sin datos' },
    };
    if (this.grafico) { await this.grafico.updateOptions(opciones, true, true); return; }
    this.grafico = new ApexCharts(el, opciones);
    await this.grafico.render();
  }

  dif(k: 'ingresos' | 'gastos' | 'beneficio') { const d = this.d()!; return (d.actual[k] ?? 0) - (d.anterior?.[k] ?? 0); }
  flecha(k: 'ingresos' | 'gastos' | 'beneficio') {
    const d = this.d()!, a = d.anterior?.[k] ?? 0, dif = this.dif(k);
    const pct = a ? Math.round(100 * dif / Math.abs(a)) : null;
    return `${dif >= 0 ? '▲' : '▼'} ${eur(Math.abs(dif))}${pct != null ? ` (${Math.abs(pct)} %)` : ''} frente al ${this.anual() ? 'año' : 'mes'} anterior${this.enCurso() ? ' completo' : ''}`;
  }
}
