import { Component, ElementRef, afterNextRender, viewChild } from '@angular/core';

/** Recuadro para firmar con el dedo. */
@Component({
  selector: 'app-firma',
  template: `
    <canvas #c class="firma" aria-label="Zona de firma"
      (pointerdown)="ini($event)" (pointermove)="mov($event)" (pointerup)="dibujando = false" (pointercancel)="dibujando = false"></canvas>
    <button type="button" class="enlace nota" (click)="borrar()">Borrar firma</button>`,
})
export class FirmaComponent {
  private c = viewChild.required<ElementRef<HTMLCanvasElement>>('c');
  dibujando = false; private ult: [number, number] | null = null; private trazo = false;

  constructor() { afterNextRender(() => this.borrar()); }

  private ctx() { return this.c().nativeElement.getContext('2d')!; }

  borrar() {
    const cv = this.c().nativeElement; const r = cv.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.round(170 * dpr);
    const x = this.ctx(); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, r.width, 170);
    x.lineWidth = 2.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#14202A'; this.trazo = false;
  }
  private pos(e: PointerEvent): [number, number] { const r = this.c().nativeElement.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  ini(e: PointerEvent) { this.dibujando = true; this.ult = this.pos(e); this.c().nativeElement.setPointerCapture(e.pointerId); }
  mov(e: PointerEvent) {
    if (!this.dibujando || !this.ult) return;
    const p = this.pos(e), x = this.ctx(); x.beginPath(); x.moveTo(...this.ult); x.lineTo(...p); x.stroke(); this.ult = p; this.trazo = true;
  }
  vacia() { return !this.trazo; }
  /** PNG reducido a 600 px de ancho como mucho. */
  png(): string | null {
    if (!this.trazo) return null;
    const cv = this.c().nativeElement; const k = Math.min(1, 600 / cv.width);
    const o = document.createElement('canvas'); o.width = Math.round(cv.width * k); o.height = Math.round(cv.height * k);
    o.getContext('2d')!.drawImage(cv, 0, 0, o.width, o.height);
    return o.toDataURL('image/png');
  }
}
