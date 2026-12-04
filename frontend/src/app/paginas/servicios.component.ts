import { DesplegableComponent } from '../comun/desplegable.component';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AlbaranDetalleComponent } from '../comun/albaran-detalle.component';
import { AlbaranFormComponent } from '../comun/albaran-form.component';
import { AuthService } from '../core/auth.service';
import { MaestrosService } from '../core/maestros.service';
import { Albaran, TIPOS_SERVICIO } from '../core/modelos';
import { ServiciosService } from '../core/servicios.service';
import { SincroService } from '../core/sincro.service';
import { eur, fechaCorta, mesLocal, rangoMes, rutaTxt } from '../core/util';

type Filtro = 'todos' | 'porfacturar' | 'sinfirma' | 'facturados';

import { SelectorMesComponent } from '../comun/selector-mes.component';
import { mesLocal as mesActualSM } from '../core/util';
@Component({
  selector: 'app-servicios',
  imports: [FormsModule, DesplegableComponent, AlbaranFormComponent, AlbaranDetalleComponent, SelectorMesComponent],
  template: `
  <div class="fila entre"><h1 class="titulo">{{ auth.gestion() ? 'Portes' : 'Mis portes' }}</h1>
    <button class="btn primario" (click)="nuevo.set(true)">{{ auth.gestion() ? 'Añadir' : 'Nuevo porte' }}</button></div>
  <div class="fila envuelve">
    <app-selector-mes [mes]="mes()" (mesChange)="cambiarMes($event)" [max]="mesActual" />
    @if (auth.gestion()) {
      <app-desplegable estilo="chip" [ngModel]="conductor()" (ngModelChange)="conductor.set($event)" [opciones]="m.opcConductores()" vacio="Todos los conductores" etiqueta="Conductor" />
    }
  </div>
  <div class="chips">@for (c of filtrosVisibles(); track c[0]) { <button class="chip" [attr.aria-pressed]="filtro() === c[0]" (click)="filtro.set(c[0])">{{ c[1] }}</button> }</div>
  @if (auth.gestion() && visibles().length) { <p class="nota">{{ visibles().length }} {{ visibles().length === 1 ? 'porte' : 'portes' }}, {{ eur(total()) }}</p> }
  <div class="lista">
    @for (a of visibles(); track a.id) {
      <button class="item" (click)="detalle.set(a)">
        <div class="crece"><div class="t">{{ ruta(a) }}</div>
          <div class="s">{{ tipos[a.tipo] }} de {{ a.maquina || 'maquinaria' }}, {{ m.nombreCliente(a.cliente_id) }}</div>
          <div class="s">{{ fechaCorta(a.fecha) }}{{ auth.gestion() ? ', ' + m.nombreUsuario(a.conductor_id) : '' }}{{ a.numero ? ', nº ' + a.numero : '' }}</div></div>
        <div class="columna"><b class="importe">{{ eur(a.importe) }}</b>
          @if (auth.gestion()) {
            <span class="pill" [class.ok]="a.factura_id" [class.aviso-p]="a.pendiente || (!a.con_firma && !a.factura_id)">{{ a.pendiente ? 'Sin enviar' : a.factura_id ? 'Facturado' : a.con_firma ? 'Por facturar' : 'Sin firma' }}</span>
          } @else if (a.pendiente || !a.con_firma) {
            <span class="pill aviso-p">{{ a.pendiente ? 'Sin enviar' : 'Sin firma' }}</span>
          }</div>
      </button>
    } @empty { <p class="nota" style="padding:14px">No hay portes con este filtro.</p> }
  </div>
  @if (nuevo()) { <app-albaran-form (cerrar)="nuevo.set(false); $event && cargar()" /> }
  @if (detalle(); as a) { <app-albaran-detalle [a]="a" (cerrar)="detalle.set(null); $event && cargar()" /> }`,
})
export class ServiciosComponent {
  mesActual = mesActualSM();
  auth = inject(AuthService); m = inject(MaestrosService);
  private srv = inject(ServiciosService); private sincro = inject(SincroService); private sub: Subscription;
  eur = eur; ruta = rutaTxt; fechaCorta = fechaCorta; tipos = TIPOS_SERVICIO;
  filtros: [Filtro, string][] = [['todos', 'Todos'], ['porfacturar', 'Por facturar'], ['sinfirma', 'Sin firma'], ['facturados', 'Facturados']];
  /** El conductor no ve nada de facturación: solo «Todos» y «Sin firma». */
  filtrosVisibles = () => this.auth.gestion() ? this.filtros : this.filtros.filter(f => f[0] === 'todos' || f[0] === 'sinfirma');
  mes = signal(mesLocal()); filtro = signal<Filtro>('todos'); conductor = signal('');
  lista = signal<Albaran[]>([]); nuevo = signal(false); detalle = signal<Albaran | null>(null);
  visibles = computed(() => this.lista().filter(a => (!this.conductor() || a.conductor_id === this.conductor()) && ({
    todos: true, porfacturar: !a.factura_id, sinfirma: !a.con_firma, facturados: !!a.factura_id } as Record<Filtro, boolean>)[this.filtro()]));
  total = computed(() => this.visibles().reduce((s, a) => s + +a.importe, 0));

  constructor() { this.m.cargar(); this.cargar(); this.sub = this.sincro.enviado.subscribe(() => this.cargar()); }
  ngOnDestroy() { this.sub.unsubscribe(); }
  cambiarMes(v: string) { if (v) { this.mes.set(v); this.cargar(); } }
  async cargar() {
    const [d, h] = rangoMes(this.mes());
    const r = await this.srv.albaranes(`desde=${d}&hasta=${h}`, `albaranes:${this.mes()}`);
    this.lista.set(r.albaranes.filter(a => a.fecha >= d && a.fecha <= h));
  }
}
