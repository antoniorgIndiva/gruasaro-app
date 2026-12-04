import { VisorFotosComponent } from '../comun/visor-fotos.component';
import { DesplegableComponent } from '../comun/desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ArchivosService } from '../core/archivos.service';
import { DatosService } from '../core/datos.service';
import { MaestrosService } from '../core/maestros.service';
import { CATEGORIAS_GASTO, FORMAS_PAGO, Gasto } from '../core/modelos';
import { SincroService } from '../core/sincro.service';
import { AuthService } from '../core/auth.service';
import { TrabajoService } from '../core/trabajo.service';
import { comprimirImagen, diaLocal, eur, fechaCorta, mesLocal, textoError, uuid } from '../core/util';

/** Gasolinera habitual de la empresa. */
const PROVEEDOR_GASOIL = 'Inpealsa';
/** Sin preguntar el IVA: se aplica el habitual de cada tipo de gasto (lo revisa la gestoría con la foto del ticket). */
const IVA_TIPO: Record<string, number> = { Seguro: 0, 'Impuestos y tasas': 0, Dietas: 10 };

interface FormGasto { id?: string; fecha: string; categoria: string; total: number | null; iva_pct: number; vehiculo_id: string; conductor_id: string;
  proveedor: string; num_factura: string; pago: string; notas: string; foto: string | null; }

import { SelectorMesComponent } from '../comun/selector-mes.component';
import { mesLocal as mesActualSM } from '../core/util';
@Component({
  selector: 'app-gastos',
  imports: [FormsModule, DesplegableComponent, SelectorMesComponent, VisorFotosComponent],
  template: `
  <div class="fila entre"><h1 class="titulo">{{ gestion ? 'Gastos' : 'Mis gastos' }}</h1><button class="btn primario" (click)="abrir()">Añadir gasto</button></div>
  <div class="fila envuelve">
    <app-selector-mes [mes]="mes()" (mesChange)="cambiarMes($event)" [max]="mesActual" />
    @if (gestion && gastos().length) { <button class="chip" (click)="arch.descargar('/api/gastos/exportar/csv?mes=' + mes(), 'gastos-' + mes() + '.csv')">Exportar para la gestoría (CSV)</button> }
  </div>
  @if (!gestion) {
    <p class="nota">Haz una foto al ticket (gasoil, peajes, AdBlue, comidas…) y apúntalo aquí. Se envía a la oficina aunque no tengas cobertura.
      Si te equivocas, avisa a la oficina para que lo corrija.</p>
  }
  <div class="kpis">
    <div class="kpi lead"><b>{{ eur(total()) }}</b><span>{{ gestion ? 'gastado' : 'apuntado' }} en {{ gastos().length }} apuntes, IVA incluido@if (gestion) { ({{ eur(total() - ivaSop()) }} sin IVA) }</span></div>
    @if (gestion) {
      <div class="kpi"><b>{{ porTipo().length ? porTipo()[0][0] : '—' }}</b><span>mayor partida</span></div>
    }
  </div>
  @if (pendientes().length) {
    <h3>Sin enviar todavía</h3>
    <div class="lista">@for (g of pendientes(); track g.id) {
      <div class="item"><div class="crece"><div class="t">{{ g.categoria }}{{ g.proveedor ? ', ' + g.proveedor : '' }}</div><div class="s">{{ fechaCorta(g.fecha) }}</div></div>
        <span class="pill aviso-p">Sin enviar</span><b class="importe">{{ eur(g.total) }}</b></div> }</div>
  }
  @if (gastos().length) {
    @if (gestion) {
    <h3>Por tipo de gasto</h3>
    <div class="lista">@for (g of porTipo(); track g[0]) { <div class="item"><div class="crece"><div class="t">{{ g[0] }}</div>
      <div class="barra"><i [style.width.%]="100 * g[1] / porTipo()[0][1]"></i></div></div><b class="importe">{{ eur(g[1]) }}</b></div> }</div>
    <h3>Por camión</h3>
    <div class="lista">@for (g of porCamion(); track g[0]) { <div class="item"><div class="crece"><div class="t">{{ g[0] }}</div>
      <div class="barra"><i [style.width.%]="100 * g[1] / porCamion()[0][1]"></i></div></div><b class="importe">{{ eur(g[1]) }}</b></div> }</div>
    }
    <h3>Apuntes</h3>
    <div class="lista">@for (g of gastos(); track g.id) {
      <button class="item" (click)="gestion && g.origen === 'oficina' && abrir(g)" [disabled]="g.origen === 'jornada' || !gestion">
        <div class="crece"><div class="t">{{ g.categoria }}{{ g.proveedor ? ', ' + g.proveedor : '' }}</div>
          <div class="s">{{ fechaCorta(g.fecha) }}{{ g.vehiculo_id ? ', ' + m.nombreVehiculo(g.vehiculo_id) : '' }}{{ g.origen === 'jornada' ? ', de la jornada de ' + m.nombreUsuario(g.conductor_id) : g.num_factura ? ', factura ' + g.num_factura : '' }}</div></div>
        @if (g.con_foto) { <span class="pill">Foto</span> }
        <b class="importe">{{ eur(g.total) }}</b></button> }</div>
  } @else { <div class="vacio"><h2>Sin gastos este mes</h2><p class="nota">El gasoil y los peajes que apuntan los conductores al cerrar la jornada también salen aquí.</p></div> }

  @if (form(); as f) {
    <div class="hoja-fondo"><form class="hoja" (ngSubmit)="guardar()">
      <div class="hoja-cab"><h2>{{ f.id ? 'Editar gasto' : 'Nuevo gasto' }}</h2><button type="button" class="x" (click)="form.set(null)" aria-label="Cerrar">✕</button></div>
      <div class="campo"><span>Foto del ticket o la factura</span>
        <div class="fila envuelve">
          <label class="btn">{{ f.foto ? 'Cambiar foto' : 'Hacer o añadir foto' }}<input type="file" accept="image/*" capture="environment" class="oculto" (change)="foto($event)"></label>
          @if (f.foto) { <button type="button" class="btn" (click)="leerTicket()" [disabled]="leyendo()">{{ leyendo() ? 'Leyendo…' : 'Rellenar con la foto' }}</button> }
        </div>
        @if (f.foto) { <div class="fotos"><button type="button" class="foto-mini" (click)="verFoto.set(0)" aria-label="Ver la foto del ticket"><img [src]="f.foto" alt="" class="ticket-img"></button></div>
          <app-visor-fotos [fotos]="[f.foto]" [(indice)]="verFoto" [borrable]="!$any(f).fotoExistente" (borrar)="quitarFotoTicket()" /> }
      </div>
      <div class="dos">
        <label class="campo"><span>Fecha</span><input name="f" type="date" [(ngModel)]="f.fecha" required></label>
        <label class="campo"><span>Tipo</span><app-desplegable name="c" [(ngModel)]="f.categoria" (ngModelChange)="cambiaTipo(f, $event)" [opciones]="opcCategorias" etiqueta="Tipo de gasto" /></label>
      </div>
      <label class="campo"><span>Total (€)</span><input name="t" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="f.total" required></label>
      <div class="dos">
        <label class="campo"><span>Camión</span><app-desplegable name="v" [(ngModel)]="f.vehiculo_id" [opciones]="m.opcVehiculos()" vacio="Ninguno" etiqueta="Camión" /></label>
        @if (gestion) {
          <label class="campo"><span>Conductor</span><app-desplegable name="co" [(ngModel)]="f.conductor_id" (ngModelChange)="ponerCamion(f)" [opciones]="m.opcConductores()" vacio="Ninguno" etiqueta="Conductor" /></label>
        }
      </div>
      <div class="dos">
        <label class="campo"><span>Proveedor</span><input name="p" [(ngModel)]="f.proveedor" list="proveedores-gasto">
          <datalist id="proveedores-gasto">@for (p of proveedoresUsados(); track p) { <option [value]="p"></option> }</datalist></label>
        <label class="campo"><span>Nº de factura</span><input name="n" [(ngModel)]="f.num_factura"></label>
      </div>
      <p class="nota">Basta con indicar el camión o el chófer; no hace falta rellenar los dos.</p>
      <label class="campo"><span>Notas</span><textarea name="no" [(ngModel)]="f.notas"></textarea></label>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <button class="btn primario bloque">Guardar gasto</button>
      @if (f.id) { <button type="button" class="btn peligro bloque" style="margin-top:10px" (click)="borrar()">{{ armado() ? 'Pulsa otra vez para borrar' : 'Borrar gasto' }}</button> }
    </form></div>
  }`,
})
export class GastosComponent {
  mesActual = mesActualSM();
  m = inject(MaestrosService); arch = inject(ArchivosService); private auth = inject(AuthService); private t = inject(TrabajoService);
  gestion = this.auth.gestion();
  pendientes = signal<Gasto[]>([]);
  private http = inject(HttpClient); private datos = inject(DatosService); private sincro = inject(SincroService);
  eur = eur; fechaCorta = fechaCorta; categorias = CATEGORIAS_GASTO; opcCategorias = CATEGORIAS_GASTO.map(c => ({ valor: c, texto: c })); pagos = FORMAS_PAGO;
  mes = signal(mesLocal()); gastos = signal<Gasto[]>([]); form = signal<FormGasto | null>(null);
  error = signal(''); armado = signal(false); leyendo = signal(false);
  total = computed(() => this.gastos().reduce((s, g) => s + +g.total, 0));
  ivaSop = computed(() => this.gastos().reduce((s, g) => s + (+g.total - +g.total / (1 + +g.iva_pct / 100)), 0));
  private agrupar = (k: (g: Gasto) => string) => { const m = new Map<string, number>(); for (const g of this.gastos()) m.set(k(g), (m.get(k(g)) ?? 0) + +g.total); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  /** Proveedores ya usados, para elegirlos sin escribir. */
  proveedoresUsados = computed(() => [...new Set([PROVEEDOR_GASOIL, ...this.gastos().map(g => g.proveedor).filter((p): p is string => !!p)])]);
  /** Al elegir conductor se pone su camión habitual. */
  ponerCamion(f: FormGasto) { const v = this.m.camionDe(f.conductor_id); if (v) f.vehiculo_id = v; }

  cambiaTipo(f: FormGasto, tipo: string) {
    // El gasoil siempre se echa en el mismo sitio: se rellena solo (se puede cambiar)
    if (tipo === 'Gasoil' && !f.proveedor) f.proveedor = PROVEEDOR_GASOIL;
    else if (tipo !== 'Gasoil' && f.proveedor === PROVEEDOR_GASOIL) f.proveedor = '';
    this.form.set({ ...f, categoria: tipo });
  }
  porTipo = computed(() => this.agrupar(g => g.categoria));
  porCamion = computed(() => this.agrupar(g => g.vehiculo_id ? this.m.nombreVehiculo(g.vehiculo_id) : 'Sin camión'));

  constructor() { this.m.cargar(); this.cargar(); this.sincro.enviado.subscribe(() => this.cargar()); }
  cambiarMes(v: string) { if (v) { this.mes.set(v); this.cargar(); } }
  async cargar() {
    try { this.gastos.set((await this.datos.obtener<Gasto[]>(`/api/gastos?mes=${this.mes()}`, `gastos:${this.mes()}`)).datos); } catch { }
    this.pendientes.set((await this.sincro.pendientesDe('/api/gastos')).map(e => e.cuerpo as Gasto));
  }

  async abrir(g?: Gasto) {
    this.error.set(''); this.armado.set(false);
    const yo = this.auth.usuario()?.id ?? '';
    this.form.set({ id: g?.id, fecha: g?.fecha ?? diaLocal(), categoria: g?.categoria ?? 'Gasoil', total: g ? +g.total : null, iva_pct: g ? +g.iva_pct : 21,
      vehiculo_id: g?.vehiculo_id ?? (this.m.fichajes() ? this.t.jornada()?.vehiculo_id : null) ?? this.m.camionDe(yo),
      conductor_id: g?.conductor_id ?? (this.m.conductores().some(u => u.id === yo) ? yo : ''), proveedor: g?.proveedor ?? '', num_factura: g?.num_factura ?? '',
      pago: g?.pago ?? '', notas: g?.notas ?? '', foto: null });
    if (!g) this.cambiaTipo(this.form()!, 'Gasoil');
    if (g?.con_foto) { const u = await this.arch.blob(`/api/gastos/${g.id}/foto`).then(b => new Promise<string>(r => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.readAsDataURL(b); })).catch(() => null); this.form.update(f => f && { ...f, foto: u, fotoExistente: true } as any); }
  }
  verFoto = signal<number | null>(null);
  quitarFotoTicket() { this.form.update(f => f && { ...f, foto: null }); }

  async foto(ev: Event) {
    const inp = ev.target as HTMLInputElement; const file = inp.files?.[0]; inp.value = ''; if (!file) return;
    try { const d = await comprimirImagen(file, 1400, 0.7); this.form.update(f => f && { ...f, foto: d, fotoExistente: false } as any); } catch { alert('No se ha podido leer la foto'); }
  }
  async leerTicket() {
    const f = this.form()!; this.leyendo.set(true); this.error.set('');
    try {
      const r = await firstValueFrom(this.http.post<any>('/api/gastos/leer-ticket', { imagen: f.foto }));
      this.form.set({ ...f, fecha: /^\d{4}-\d{2}-\d{2}$/.test(r.fecha) ? r.fecha : f.fecha, total: +r.total || f.total, iva_pct: r.iva_pct ?? f.iva_pct,
        proveedor: r.proveedor || f.proveedor, num_factura: r.num_factura || f.num_factura, categoria: r.categoria || f.categoria });
    } catch (e) { this.error.set(textoError(e)); } finally { this.leyendo.set(false); }
  }
  async guardar() {
    const f = this.form()! as FormGasto & { fotoExistente?: boolean }; this.error.set('');
    if (!f.total) { this.error.set('Indica el importe'); return; }
    const v = (s: string) => s.trim() || null;
    const body = { id: f.id ?? uuid(), fecha: f.fecha, categoria: f.categoria, total: +f.total, iva_pct: IVA_TIPO[f.categoria] ?? 21, vehiculo_id: f.vehiculo_id || null,
      conductor_id: f.conductor_id || null, proveedor: v(f.proveedor), num_factura: v(f.num_factura), pago: f.pago || null, notas: v(f.notas),
      foto: f.fotoExistente ? null : f.foto };
    try {
      if (f.id) await firstValueFrom(this.http.put(`/api/gastos/${f.id}`, body));
      else await this.sincro.registrar({ id: body.id, metodo: 'POST', url: '/api/gastos', cuerpo: body, descripcion: `Gasto: ${f.categoria}` });
      this.form.set(null); setTimeout(() => this.cargar(), 600);
    } catch (e) { this.error.set(textoError(e)); }
  }
  async borrar() {
    if (!this.armado()) { this.armado.set(true); return; }
    try { await firstValueFrom(this.http.delete(`/api/gastos/${this.form()!.id}`)); this.form.set(null); this.cargar(); }
    catch (e) { this.error.set(textoError(e)); }
  }
}
