import { Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';
import { mesLocal } from '../core/util';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sumarMes = (m: string, n: number) => { const [a, b] = m.split('-').map(Number); const d = new Date(a, b - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** Selector de mes: flechas para ir al anterior o al siguiente y, al pulsar el nombre, un calendario de meses. */
@Component({
  selector: 'app-selector-mes',
  template: `
  <div class="smes" [class.abierto]="abierto()">
    <button type="button" class="smes-flecha" (click)="mover(-1)" aria-label="Mes anterior">‹</button>
    <button type="button" class="smes-nombre" (click)="abrir()" [attr.aria-expanded]="abierto()" aria-haspopup="dialog">
      <span>{{ nombre() }}</span><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    </button>
    <button type="button" class="smes-flecha" (click)="mover(1)" [disabled]="!!max() && mes() >= max()!" aria-label="Mes siguiente">›</button>
    @if (mes() !== actual) { <button type="button" class="smes-hoy" (click)="poner(actual)">Este mes</button> }

    @if (abierto()) {
      <div class="smes-pop" role="dialog" aria-label="Elegir mes">
        <div class="smes-anio">
          <button type="button" (click)="anio.set(anio() - 1)" aria-label="Año anterior">‹</button>
          <b>{{ anio() }}</b>
          <button type="button" (click)="anio.set(anio() + 1)" [disabled]="!!max() && anio() >= +max()!.slice(0, 4)" aria-label="Año siguiente">›</button>
        </div>
        <div class="smes-rejilla">
          @for (m of meses; track $index) {
            <button type="button" [class.sel]="clave($index) === mes()" [class.hoy]="clave($index) === actual"
                    [disabled]="!!max() && clave($index) > max()!" (click)="poner(clave($index))">{{ m.slice(0, 3) }}</button>
          }
        </div>
      </div>
    }
  </div>`,
})
export class SelectorMesComponent {
  private el = inject(ElementRef);
  mes = model.required<string>();          // AAAA-MM
  max = input<string | null>(null);        // no deja pasar de este mes (p. ej. el actual)
  abierto = signal(false);
  anio = signal(new Date().getFullYear());
  actual = mesLocal();
  meses = MESES;
  nombre = computed(() => { const [a, m] = this.mes().split('-').map(Number); return `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} ${a}`; });

  clave(i: number) { return `${this.anio()}-${String(i + 1).padStart(2, '0')}`; }
  abrir() { this.anio.set(+this.mes().slice(0, 4)); this.abierto.set(!this.abierto()); }
  poner(m: string) { this.mes.set(m); this.abierto.set(false); }
  mover(n: number) { const m = sumarMes(this.mes(), n); if (!this.max() || m <= this.max()!) this.poner(m); }

  @HostListener('document:click', ['$event']) fuera(e: Event) { if (this.abierto() && !this.el.nativeElement.contains(e.target)) this.abierto.set(false); }
  @HostListener('document:keydown.escape') escape() { this.abierto.set(false); }
}
