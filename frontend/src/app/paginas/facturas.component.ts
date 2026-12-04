import { DesplegableComponent } from '../comun/desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ArchivosService } from '../core/archivos.service';
import { DatosService } from '../core/datos.service';
import { MaestrosService } from '../core/maestros.service';
import { Albaran, Factura } from '../core/modelos';
import { conceptoAuto, diaLocal, diasHasta, eur, fechaCorta, fechaLarga, mesLocal, rangoMes, textoError } from '../core/util';
import { AlbaranFormComponent } from '../comun/albaran-form.component';

type Filtro = 'pendientes' | 'vencidas' | 'cobradas' | 'todas';
interface Linea { a: Albaran; incluir: boolean; importe: number; descripcion: string; }

import { SelectorMesComponent } from '../comun/selector-mes.component';
import { mesLocal as mesActualSM } from '../core/util';
@Component({
  selector: 'app-facturas',
  imports: [FormsModule, DesplegableComponent, SelectorMesComponent, AlbaranFormComponent],
  template: `
  <div class="fila entre"><h1 class="titulo">Facturas</h1><button class="btn primario" (click)="abrirNueva()">Nueva factura</button></div>
  <div class="aviso" style="margin-bottom:12px">Facturación sin Verifactu todavía: no usar con clientes reales hasta conectarla.</div>
  <section class="panel control-cobros">
    <div><b>Control de cobros</b><span class="nota">Hoja en PDF con las facturas del mes, quién ha pagado y quién no (y lo pendiente de meses anteriores).</span></div>
    <div class="fila envuelve">
      <app-selector-mes [mes]="mesControl()" (mesChange)="mesControl.set($event)" [max]="mesActual" />
      <button class="btn primario" (click)="controlPdf()" [disabled]="generando()">{{ generando() ? 'Generando…' : 'Descargar PDF' }}</button>
    </div>
  </section>
  <div class="kpis">
    <div class="kpi lead"><b>{{ eur(pendiente()) }}</b><span>pendiente de cobro en {{ pendientes().length }} facturas, IVA incluido</span></div>
    <div class="kpi"><b>{{ eur(vencido()) }}</b><span>vencido ({{ vencidas().length }})</span></div>
    <div class="kpi"><b>{{ eur(cobradoMes()) }}</b><span>cobrado este mes</span></div>
  </div>
  @if (deuda().length) {
    <h3>Lo que debe cada cliente</h3>
    <div class="lista">@for (d of deuda(); track d[0]) { <div class="item"><div class="crece"><div class="t">{{ d[0] }}</div>
      <div class="barra"><i [style.width.%]="100 * d[1] / deuda()[0][1]"></i></div></div><b class="importe">{{ eur(d[1]) }}</b></div> }</div>
  }
  <h3>Listado</h3>
  <div class="chips">@for (c of filtros; track c[0]) { <button class="chip" [attr.aria-pressed]="filtro() === c[0]" (click)="filtro.set(c[0])">{{ c[1] }}</button> }</div>
  <div class="lista">@for (f of visibles(); track f.id) {
    <button class="item" (click)="ver.set(f)">
      <div class="crece"><div class="t">{{ f.codigo }}</div><div class="s">{{ f.cliente['nombre'] }}, {{ fechaCorta(f.fecha) }}, {{ f.lineas.length }} {{ f.lineas.length === 1 ? 'porte' : 'portes' }}</div></div>
      <div class="columna"><b class="importe">{{ eur(f.total) }}</b><span class="pill" [class]="clase(f)">{{ estado(f) }}</span></div>
    </button> } @empty { <p class="nota" style="padding:14px">Ninguna factura con este filtro.</p> }</div>

  @if (nueva()) {
    <div class="hoja-fondo"><div class="hoja">
      <div class="hoja-cab"><h2>Nueva factura</h2><button class="x" (click)="nueva.set(false)" aria-label="Cerrar">✕</button></div>
      <div class="dos">
        <label class="campo"><span>Cliente</span><app-desplegable [(ngModel)]="clienteId" (ngModelChange)="cargarLineas()" [opciones]="m.opcClientes()" vacio="Elige cliente" etiqueta="Cliente" /></label>
        <label class="campo"><span>Portes hasta el día</span><input type="date" [(ngModel)]="hasta" (ngModelChange)="cargarLineas()" [max]="hoy">
          <small>Entran todos los portes sin facturar del cliente hasta ese día, también los de meses anteriores.</small></label>
      </div>
      @if (clienteId && !lineas().length) { <p class="nota">Este cliente no tiene portes sin facturar hasta ese día.</p> }
      @for (l of lineas(); track l.a.id) {
        <div class="linea fac-linea" [class.fuera]="!l.incluir">
          <div class="crece">
            <div class="nota"><b>{{ fechaCorta(l.a.fecha) }}{{ l.a.numero ? ' · nº ' + l.a.numero : '' }}</b> {{ l.descripcion }}</div>
            <div class="nota">{{ l.a.maq || l.a.ctr ? 'Chasis ' + (l.a.maq || l.a.ctr) : 'Sin nº de máquina ni C.T.R.' }}@if (!l.a.con_firma) { <span class="pill aviso-p">Sin firma</span> }</div>
            <div class="fac-acc">
              <button type="button" class="enlace nota" (click)="editando.set(l.a)">Editar</button>
              @if (l.incluir) { <button type="button" class="enlace nota peligro-txt" (click)="l.incluir = false; recalcular()">Quitar de esta factura</button> }
              @else { <button type="button" class="enlace nota" (click)="l.incluir = true; recalcular()">Volver a incluir</button> }
            </div>
          </div>
          <input type="number" step="0.01" min="0" [(ngModel)]="l.importe" (ngModelChange)="recalcular()" [disabled]="!l.incluir" aria-label="Importe">
        </div>
      }
      @if (fuera()) { <p class="nota">{{ fuera() }} {{ fuera() === 1 ? 'porte quitado: queda' : 'portes quitados: quedan' }} sin facturar y saldrán en la próxima factura.</p> }
      @if (lineas().length) {
        <div class="totales"><div><span>Base imponible</span><span>{{ eur(calc().base) }}</span></div>
          <div><span>IVA {{ calc().ivaPct }}%</span><span>{{ eur(calc().iva) }}</span></div>
          @if (calc().retPct) { <div><span>Retención IRPF {{ calc().retPct }}%</span><span>−{{ eur(calc().ret) }}</span></div> }
          <div class="gran"><span>Total</span><span>{{ eur(calc().total) }}</span></div></div>
      }
      <p class="nota">Al emitirla recibe el siguiente número de la serie y ya no se puede modificar: los errores se corrigen con una rectificativa.</p>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <button class="btn primario bloque" [disabled]="!calc().n || emitiendo()" (click)="emitir()">Emitir factura</button>
    </div></div>
  }
  @if (editando(); as a) { <div class="encima-todo"><app-albaran-form [albaran]="a" (cerrar)="editando.set(null); $event && cargarLineas()" /></div> }

  @if (ver(); as f) {
    <div class="hoja-fondo"><div class="hoja">
      <div class="hoja-cab"><h2>Factura {{ f.codigo }}</h2><button class="x" (click)="ver.set(null)" aria-label="Cerrar">✕</button></div>
      <div class="fila entre"><span class="pill" [class]="clase(f)">{{ estado(f) }}</span>
        <span class="nota">{{ f.fecha_cobro ? 'Cobrada el ' + fechaCorta(f.fecha_cobro) : f.rectificativa ? 'Rectificativa' : 'Vence el ' + fechaCorta(f.vencimiento) }}</span></div>
      <div class="tarjeta">
        <div class="dos"><div class="nota"><b>Emisor</b><br>{{ f.emisor['titular'] || f.emisor['nombre'] }}<br>NIF {{ f.emisor['nif'] }}</div>
          <div class="nota"><b>Cliente</b><br>{{ f.cliente['nombre'] }}<br>CIF {{ f.cliente['cif'] }}</div></div>
        @if (f.motivo) { <p class="nota"><b>Motivo:</b> {{ f.motivo }}</p> }
        @for (l of f.lineas; track $index) { <div class="linea"><span class="crece nota">{{ l.descripcion }}</span><b>{{ eur(l.importe) }}</b></div> }
        <div class="totales"><div><span>Base</span><span>{{ eur(f.base) }}</span></div><div><span>IVA {{ f.iva_pct }}%</span><span>{{ eur(f.iva) }}</span></div>
          @if (+f.ret_pct) { <div><span>Retención {{ f.ret_pct }}%</span><span>−{{ eur(f.ret) }}</span></div> }
          <div class="gran"><span>Total</span><span>{{ eur(f.total) }}</span></div></div>
      </div>
      <div class="acciones">
        <button class="btn primario" (click)="arch.descargar('/api/facturas/' + f.id + '/pdf', 'factura-' + f.codigo + '.pdf')">Descargar PDF</button>
        @if (!f.rectificativa && f.estado === 'emitida') { <button class="btn oscuro" (click)="cobro(f, true)">Marcar como cobrada</button> }
        @if (f.estado === 'cobrada') { <button class="btn" (click)="cobro(f, false)">Deshacer cobro</button> }
        @if (reclamable(f)) { <a class="btn" [href]="reclamar(f)">Reclamar por email</a> }
      </div>
      @if (!f.rectificativa && f.estado === 'emitida') {
        <div class="acciones"><button class="btn peligro" (click)="rectificar(f)">Emitir rectificativa</button></div>
      }
      @if (error()) { <p class="error">{{ error() }}</p> }
    </div></div>
  }`,
})
export class FacturasComponent {
  mesActual = mesActualSM();
  mesControl = signal(mesActualSM());
  generando = signal(false);
  async controlPdf() {
    this.generando.set(true);
    try { await this.arch.descargar(`/api/facturas/resumen-pdf?mes=${this.mesControl()}`, `control-cobros-${this.mesControl()}.pdf`); }
    finally { this.generando.set(false); }
  }
  m = inject(MaestrosService); arch = inject(ArchivosService);
  private http = inject(HttpClient); private datos = inject(DatosService);
  eur = eur; fechaCorta = fechaCorta;
  filtros: [Filtro, string][] = [['pendientes', 'Pendientes'], ['vencidas', 'Vencidas'], ['cobradas', 'Cobradas'], ['todas', 'Todas']];
  facturas = signal<Factura[]>([]); filtro = signal<Filtro>('pendientes');
  ver = signal<Factura | null>(null); nueva = signal(false); error = signal(''); emitiendo = signal(false);
  clienteId = ''; hoy = diaLocal(); hasta = diaLocal(); lineas = signal<Linea[]>([]);
  editando = signal<Albaran | null>(null);
  fuera = computed(() => { this.calc(); return this.lineas().filter(l => !l.incluir).length; });
  calc = signal({ base: 0, iva: 0, ret: 0, total: 0, ivaPct: 21, retPct: 0, n: 0 });

  pendientes = computed(() => this.facturas().filter(f => f.estado === 'emitida' && !f.rectificativa));
  vencidas = computed(() => this.pendientes().filter(f => (diasHasta(f.vencimiento) ?? 0) < 0));
  pendiente = computed(() => this.pendientes().reduce((s, f) => s + +f.total, 0));
  vencido = computed(() => this.vencidas().reduce((s, f) => s + +f.total, 0));
  cobradoMes = computed(() => this.facturas().filter(f => f.fecha_cobro?.startsWith(mesLocal())).reduce((s, f) => s + +f.total, 0));
  deuda = computed(() => {
    const m = new Map<string, number>(); for (const f of this.pendientes()) m.set(f.cliente['nombre'] ?? '', (m.get(f.cliente['nombre'] ?? '') ?? 0) + +f.total);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  });
  visibles = computed(() => this.facturas().filter(f => ({ todas: true, pendientes: f.estado === 'emitida' && !f.rectificativa,
    vencidas: f.estado === 'emitida' && !f.rectificativa && (diasHasta(f.vencimiento) ?? 0) < 0, cobradas: f.estado === 'cobrada' } as Record<Filtro, boolean>)[this.filtro()]));

  constructor() { this.m.cargar(); this.cargar(); }
  async cargar() { try { this.facturas.set((await this.datos.obtener<Factura[]>('/api/facturas', 'facturas')).datos); } catch { } }

  estado(f: Factura) {
    if (f.rectificativa) return 'Rectificativa';
    if (f.estado === 'cobrada') return 'Cobrada'; if (f.estado === 'rectificada') return 'Rectificada';
    const d = diasHasta(f.vencimiento) ?? 0; return d < 0 ? `Vencida hace ${-d} días` : d === 0 ? 'Vence hoy' : `Vence en ${d} días`;
  }
  clase(f: Factura) { return f.estado === 'cobrada' ? 'pill ok' : f.estado !== 'emitida' || f.rectificativa ? 'pill' : (diasHasta(f.vencimiento) ?? 0) < 0 ? 'pill malo' : 'pill aviso-p'; }

  abrirNueva() { this.error.set(''); this.clienteId = ''; this.hoy = diaLocal(); this.hasta = this.hoy; this.lineas.set([]); this.recalcular(); this.nueva.set(true); }
  async cargarLineas() {
    if (!this.clienteId || !this.hasta) { this.lineas.set([]); this.recalcular(); return; }
    const quitados = new Set(this.lineas().filter(l => !l.incluir).map(l => l.a.id));
    try {
      const l = await firstValueFrom(this.http.get<Albaran[]>(`/api/albaranes?cliente_id=${this.clienteId}&sin_facturar=true&hasta=${this.hasta}`));
      this.lineas.set(l.sort((a, b) => a.fecha.localeCompare(b.fecha)).map(a => ({ a, incluir: !quitados.has(a.id), importe: +a.importe,
        descripcion: a.concepto || conceptoAuto(a) })));
    } catch (e) { this.error.set(textoError(e)); }
    this.recalcular();
  }
  recalcular() {
    const e = this.m.empresa(); const sel = this.lineas().filter(l => l.incluir);
    const r = (x: number) => Math.round(x * 100) / 100;
    const base = r(sel.reduce((s, l) => s + (+l.importe || 0), 0)), ivaPct = +(e?.iva_pct ?? 21), retPct = +(e?.retencion_pct ?? 0);
    const iva = r(base * ivaPct / 100), ret = r(base * retPct / 100);
    this.calc.set({ base, iva, ret, total: r(base + iva - ret), ivaPct, retPct, n: sel.length });
  }
  async emitir() {
    this.error.set(''); this.emitiendo.set(true);
    try {
      const f = await firstValueFrom(this.http.post<Factura>('/api/facturas', { cliente_id: this.clienteId,
        lineas: this.lineas().filter(l => l.incluir).map(l => ({ albaran_id: l.a.id, importe: +l.importe })) }));
      this.nueva.set(false); await this.cargar(); this.ver.set(f);
    } catch (e) { this.error.set(textoError(e)); } finally { this.emitiendo.set(false); }
  }
  async cobro(f: Factura, cobrar: boolean) {
    try {
      const r = await firstValueFrom(cobrar ? this.http.post<Factura>(`/api/facturas/${f.id}/cobro`, { fecha: diaLocal() }) : this.http.delete<Factura>(`/api/facturas/${f.id}/cobro`));
      this.ver.set(r); this.cargar();
    } catch (e) { this.error.set(textoError(e)); }
  }
  async rectificar(f: Factura) {
    const motivo = prompt(`Se emitirá una factura rectificativa que anula la ${f.codigo} por completo y sus portes volverán a quedar por facturar. Motivo:`);
    if (!motivo || motivo.trim().length < 5) return;
    try { const r = await firstValueFrom(this.http.post<Factura>(`/api/facturas/${f.id}/rectificar`, { motivo: motivo.trim() })); await this.cargar(); this.ver.set(r); }
    catch (e) { this.error.set(textoError(e)); }
  }
  reclamable(f: Factura) { return f.estado === 'emitida' && !f.rectificativa && (diasHasta(f.vencimiento) ?? 0) < 0 && !!f.cliente['email']; }
  reclamar(f: Factura) {
    const cuerpo = `Buenos días:\n\nLes recordamos que la factura ${f.codigo}, del ${fechaLarga(f.fecha)}, por importe de ${eur(f.total)}, venció el ${fechaLarga(f.vencimiento)} y no nos consta su pago.\n\nSi ya la han abonado, por favor ignoren este mensaje.\n\nUn saludo,\nGrúas Aro`;
    return `mailto:${f.cliente['email']}?subject=${encodeURIComponent('Factura ' + f.codigo + ' pendiente de pago')}&body=${encodeURIComponent(cuerpo)}`;
  }
}
