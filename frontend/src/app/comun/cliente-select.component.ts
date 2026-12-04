import { DesplegableComponent } from './desplegable.component';
import { Component, effect, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MaestrosService } from '../core/maestros.service';
import { SincroService } from '../core/sincro.service';
import { textoError } from '../core/util';

/** Selector de cliente con alta rápida («＋ Nuevo cliente…») sin perder el formulario en el que se está. */
@Component({
  selector: 'app-cliente-select',
  imports: [FormsModule, DesplegableComponent],
  template: `
    <app-desplegable [(ngModel)]="sel" [ngModelOptions]="{standalone: true}" (ngModelChange)="cambiar($event)" [requerido]="requerido()"
      [opciones]="m.opcClientes()" vacio="Elige cliente" etiqueta="Cliente" accion="＋ Nuevo cliente…" (accionPulsada)="cambiar('__nuevo__')" />
    @if (alta()) {
      <div class="hoja-fondo encima">
        <div class="hoja" role="dialog" aria-label="Nuevo cliente" (keydown.enter)="$event.preventDefault(); guardar()">
          <div class="hoja-cab"><h2>Nuevo cliente</h2><button type="button" class="x" (click)="alta.set(false)" aria-label="Cerrar">✕</button></div>
          @if (!sincro.enLinea()) { <div class="aviso">Para dar de alta un cliente hace falta conexión.</div> }
          <label class="campo"><span>Nombre o razón social</span><input name="cs_n" [ngModelOptions]="{standalone: true}" [(ngModel)]="nombre" required></label>
          <div class="dos">
            <label class="campo"><span>CIF / NIF</span><input name="cs_c" [ngModelOptions]="{standalone: true}" [(ngModel)]="cif"></label>
            <label class="campo"><span>Teléfono</span><input name="t" type="tel" [(ngModel)]="telefono"></label>
          </div>
          <label class="campo"><span>Población</span><input name="cs_p" [ngModelOptions]="{standalone: true}" [(ngModel)]="poblacion"></label>
          <p class="nota">El resto de datos (email de facturación, días de pago…) se completan después en Clientes.</p>
          @if (error()) { <p class="error">{{ error() }}</p> }
          <button type="button" class="btn primario bloque" (click)="guardar()">{{ duplicado() ? 'Darlo de alta igualmente' : 'Dar de alta' }}</button>
        </div>
      </div>
    }`,
})
export class ClienteSelectComponent {
  m = inject(MaestrosService);
  sincro = inject(SincroService);
  valor = model<string>('');
  requerido = input(true);
  alta = signal(false); error = signal(''); duplicado = signal(false);
  nombre = ''; cif = ''; telefono = ''; poblacion = '';

  sel = '';
  constructor() { effect(() => { this.sel = this.valor() ?? ''; }); }

  cambiar(v: string) {
    if (v === '__nuevo__') {
      setTimeout(() => this.sel = this.valor() ?? '');
      this.nombre = this.cif = this.telefono = this.poblacion = ''; this.error.set(''); this.duplicado.set(false); this.alta.set(true);
      return;
    }
    this.valor.set(v);
  }

  async guardar() {
    this.error.set('');
    if (!this.nombre.trim()) { this.error.set('Indica el nombre'); return; }
    try {
      const c = await this.m.crearCliente({ nombre: this.nombre.trim(), cif: this.cif || null, telefono: this.telefono || null,
        poblacion: this.poblacion || null }, this.duplicado());
      this.alta.set(false); this.valor.set(c.id); this.sel = c.id;
    } catch (e: any) {
      if (e?.status === 409) this.duplicado.set(true);
      this.error.set(textoError(e));
    }
  }
}
