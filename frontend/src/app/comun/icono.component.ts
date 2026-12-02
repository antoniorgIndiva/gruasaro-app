import { Component, computed, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { inject } from '@angular/core';

/** Iconos de línea propios (24×24, trazo 1.8). */
const TRAZOS: Record<string, string> = {
  hoy: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  agenda: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2"/>',
  servicios: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 11h7M9 14.5h7M9 18h4"/>',
  resumen: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="7"/><rect x="10.5" y="6" width="3" height="12"/><rect x="15.5" y="13.5" width="3" height="4.5"/>',
  facturas: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  gastos: '<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5V20"/><path d="M3.5 20h12"/><path d="M7.5 8h4"/><path d="M14 9h2.2a1.3 1.3 0 0 1 1.3 1.3V16a1.5 1.5 0 0 0 3 0V8.5L18 6"/>',
  clientes: '<path d="M4 20V6.5L11 4v16"/><path d="M11 9h8.5v11"/><path d="M3 20h18"/><path d="M7 8.5h1M7 12h1M7 15.5h1M14.5 12.5h1.5M14.5 16h1.5"/>',
  fichajes: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4.2l2.8 1.8"/><path d="M9.5 2.8h5"/>',
  equipo: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.3.2 4 1.7 4.5 4.4"/>',
  flota: '<path d="M2.5 16.5V7h11v9.5"/><path d="M13.5 10h4l3 3.5v3h-1.5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/><path d="M8.8 17.5h6.4M2.5 16.5h2.7"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  mas: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  salir: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 8l-4 4 4 4M6 12h9.5"/>',
  nube: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17.5 18.5z"/><path d="M12 11v5M9.8 13.8 12 16l2.2-2.2"/>',
  enfocar: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  mas1: '<path d="M12 5v14M5 12h14"/>',
};

@Component({
  selector: 'app-icono',
  template: `<svg viewBox="0 0 24 24" [attr.width]="tam()" [attr.height]="tam()" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" [innerHTML]="svg()"></svg>`,
  styles: [':host { display: inline-flex; flex: none; }'],
})
export class IconoComponent {
  private san = inject(DomSanitizer);
  nombre = input.required<string>();
  tam = input(20);
  svg = computed(() => this.san.bypassSecurityTrustHtml(TRAZOS[this.nombre()] ?? ''));
}
