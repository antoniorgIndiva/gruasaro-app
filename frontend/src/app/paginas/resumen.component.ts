import { AuthService } from '../core/auth.service';
import { Component, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DatosService } from '../core/datos.service';
import { Resumen } from '../core/modelos';
import { eur, fechaCorta, mesLocal } from '../core/util';

import { SelectorMesComponent } from '../comun/selector-mes.component';
import { BeneficiosComponent } from '../comun/beneficios.component';
import { mesLocal as mesActualSM } from '../core/util';
@Component({
  selector: 'app-resumen',
  imports: [FormsModule, RouterLink, SelectorMesComponent, BeneficiosComponent],
  template: `
  <h1 class="titulo">Resumen</h1>
  <div class="res-periodo">
    <div class="seg res-vista" role="group" aria-label="Ver por">
      <button type="button" [attr.aria-pressed]="vista() === 'mes'" (click)="ponerVista('mes')">Mes</button>
      <button type="button" [attr.aria-pressed]="vista() === 'anio'" (click)="ponerVista('anio')">Año</button>
    </div>
    @if (vista() === 'mes') { <app-selector-mes [mes]="mes()" (mesChange)="cambiar($event)" [max]="mesActual" /> }
    @else {
      <div class="smes">
        <button type="button" class="smes-flecha" (click)="moverAnio(-1)" aria-label="Año anterior">‹</button>
        <span class="smes-nombre res-anio">{{ anio() }}</span>
        <button type="button" class="smes-flecha" (click)="moverAnio(1)" [disabled]="anio() >= anioActual" aria-label="Año siguiente">›</button>
        @if (anio() !== anioActual) { <button type="button" class="smes-hoy" (click)="anio.set(anioActual); cargar()">Este año</button> }
      </div>
    }
  </div>
  @if (r(); as r) {
    <div class="kpis">
      <div class="kpi lead"><b>{{ eur(r.por_facturar.importe) }}</b><span>por facturar en {{ r.por_facturar.albaranes }} portes</span></div>
      <div class="kpi"><b>{{ eur(r.pendiente_cobro.importe) }}</b><span>pendiente de cobro{{ r.pendiente_cobro.vencidas ? ', ' + r.pendiente_cobro.vencidas + ' vencidas' : '' }}</span></div>
      <div class="kpi"><b>{{ eur(r.servicios_mes.importe) }}</b><span>en {{ r.servicios_mes.albaranes }} portes {{ vista() === 'anio' ? 'este año' : 'este mes' }}, sin IVA</span></div>
      @if (auth.encargado()) {
        <div class="kpi"><b>{{ r.km_mes.toLocaleString('es-ES') }}</b><span>km recorridos</span></div>
      }
    </div>
    @if (r.por_facturar.albaranes) { <a class="btn primario bloque" routerLink="/facturas">Facturar portes pendientes</a> }
    @if (auth.encargado()) { <app-beneficios [mes]="periodo()" (elegir)="cambiar($event)" /> }
    <h3>Importe por conductor</h3>
    <div class="lista">@for (p of r.por_conductor; track p.conductor_id) {
      <div class="item bloque-item"><div class="fila entre"><b>{{ p.nombre }}</b><b class="importe">{{ eur(p.importe) }}</b></div>
        <div class="barra"><i [style.width.%]="max() ? 100 * p.importe / max() : 0"></i></div>
        <div class="s">{{ p.servicios }} porte{{ p.servicios === 1 ? '' : 's' }}{{ p.km ? ', ' + p.km + ' km' : '' }}, {{ p.porcentaje }} % {{ vista() === 'anio' ? 'del año' : 'del mes' }}</div></div> }</div>
    <h3>Avisos de caducidad</h3>
    @if (r.avisos.length) {
      <div class="lista">@for (a of r.avisos; track a.ref + a.documento) {
        <div class="item"><div class="crece"><div class="t">{{ a.nombre }}</div><div class="s">{{ a.documento }}, {{ fechaCorta(a.fecha) }}</div></div>
          <span class="pill" [class.malo]="a.grave" [class.aviso-p]="!a.grave">{{ a.dias < 0 ? 'Caducado hace ' + (-a.dias) + ' días' : 'Caduca en ' + a.dias + ' días' }}</span></div> }</div>
    } @else { <p class="nota">Nada caduca en los próximos 30 días.</p> }
  } @else { <p class="nota">Cargando…</p> }`,
})
export class ResumenComponent {
  auth = inject(AuthService);
  mesActual = mesActualSM();
  private datos = inject(DatosService);
  eur = eur; fechaCorta = fechaCorta;
  mes = signal(mesLocal()); r = signal<Resumen | null>(null); max = signal(0);
  anioActual = +mesLocal().slice(0, 4);
  vista = signal<'mes' | 'anio'>('mes'); anio = signal(this.anioActual);
  /** AAAA-MM o, en la vista anual, AAAA. */
  periodo = computed(() => this.vista() === 'anio' ? String(this.anio()) : this.mes());
  constructor() { this.cargar(); }
  /** Elegir un mes (también al pulsarlo en el gráfico) lleva a la vista mensual. */
  cambiar(m: string) { if (m) { this.mes.set(m); this.vista.set('mes'); this.cargar(); } }
  ponerVista(v: 'mes' | 'anio') { if (v === 'anio') this.anio.set(+this.mes().slice(0, 4)); this.vista.set(v); this.cargar(); }
  moverAnio(n: number) { this.anio.update(a => Math.min(this.anioActual, a + n)); this.cargar(); }
  async cargar() {
    const p = this.periodo();
    try { const x = (await this.datos.obtener<Resumen>(`/api/resumen?mes=${p}`, `resumen:${p}`)).datos;
      this.r.set(x); this.max.set(Math.max(0, ...x.por_conductor.map(p => p.importe))); } catch { }
  }
}
