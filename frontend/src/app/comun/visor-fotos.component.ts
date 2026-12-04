import { Component, HostListener, computed, input, model, output } from '@angular/core';

/** Visor de fotos a pantalla completa: pasar con flechas o deslizando, cerrar y, si se permite, eliminar. */
@Component({
  selector: 'app-visor-fotos',
  template: `
  @if (indice() !== null && fotos().length) {
    <div class="visor" role="dialog" aria-label="Foto en grande" (click)="cerrar()">
      <div class="visor-barra" (click)="$event.stopPropagation()">
        <span>{{ (indice() ?? 0) + 1 }} de {{ fotos().length }}</span>
        <div class="visor-botones">
          @if (borrable()) {
            <button type="button" class="visor-btn peligro" (click)="borrarActual()" aria-label="Eliminar foto" title="Eliminar foto">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/></svg>
              <span>Eliminar</span>
            </button>
          }
          <button type="button" class="visor-btn" (click)="cerrar()" aria-label="Cerrar" title="Cerrar">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>
      </div>
      <img [src]="actual()" alt="Foto {{ (indice() ?? 0) + 1 }}" (click)="$event.stopPropagation()"
        (touchstart)="toque = $event.touches[0].clientX" (touchend)="deslizar($event)">
      @if (fotos().length > 1) {
        <button type="button" class="visor-nav izq" (click)="$event.stopPropagation(); mover(-1)" aria-label="Foto anterior">‹</button>
        <button type="button" class="visor-nav der" (click)="$event.stopPropagation(); mover(1)" aria-label="Foto siguiente">›</button>
      }
    </div>
  }`,
})
export class VisorFotosComponent {
  fotos = input<string[]>([]);
  /** Foto abierta; null = visor cerrado. */
  indice = model<number | null>(null);
  borrable = input(false);
  borrar = output<number>();
  toque: number | null = null;

  actual = computed(() => { const i = this.indice(); return i === null ? '' : this.fotos()[Math.min(i, this.fotos().length - 1)]; });

  cerrar() { this.indice.set(null); }
  mover(d: number) { const n = this.fotos().length, i = this.indice(); if (i !== null && n) this.indice.set((i + d + n) % n); }
  deslizar(e: TouchEvent) {
    if (this.toque === null) return;
    const dx = e.changedTouches[0].clientX - this.toque; this.toque = null;
    if (Math.abs(dx) > 50) this.mover(dx < 0 ? 1 : -1);
  }
  borrarActual() {
    const i = this.indice(); if (i === null) return;
    this.borrar.emit(i);
    const quedan = this.fotos().length - 1;
    this.indice.set(quedan > 0 ? Math.min(i, quedan - 1) : null);
  }

  @HostListener('document:keydown', ['$event'])
  tecla(e: KeyboardEvent) {
    if (this.indice() === null) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.cerrar(); }
    else if (e.key === 'ArrowRight') this.mover(1);
    else if (e.key === 'ArrowLeft') this.mover(-1);
  }
}
