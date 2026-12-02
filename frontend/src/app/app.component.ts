import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';

/** ¿Hay algo a medio hacer en pantalla (un albarán, un formulario abierto)? Entonces no se recarga sola. */
const ocupado = () => !!document.querySelector('.hoja-fondo, form.ent-form input:focus');

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />
  @if (nueva()) {
    <div class="nueva-version" role="status">
      <span>Hay una versión nueva de la app.</span>
      <button (click)="actualizar()">Actualizar</button>
      <button class="cerrar" (click)="nueva.set(false)" aria-label="Más tarde">✕</button>
    </div>
  }`,
})
export class AppComponent {
  private sw = inject(SwUpdate);
  nueva = signal(false);

  constructor() {
    if (!this.sw.isEnabled) return;
    // Las actualizaciones llegan solas: la app descarga la versión nueva en segundo plano y la aplica
    // en cuanto no molesta (al salir de la app o al abrirla). Nunca hace falta reinstalarla.
    this.sw.versionUpdates.subscribe(e => {
      if (e.type !== 'VERSION_READY') return;
      if (document.visibilityState === 'hidden' && !ocupado()) location.reload();
      else if (!ocupado() && performance.now() < 15_000) location.reload();   // recién abierta: se actualiza al momento
      else this.nueva.set(true);                                              // en uso: se ofrece, sin cortar lo que se esté haciendo
    });
    this.sw.unrecoverable.subscribe(() => location.reload());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.sw.checkForUpdate().catch(() => {});
      else if (this.nueva() && !ocupado()) location.reload();
    });
    setInterval(() => this.sw.checkForUpdate().catch(() => {}), 15 * 60_000);
  }

  actualizar() {
    if (ocupado() && !confirm('Tienes un formulario abierto. Si actualizas ahora se perderá lo que no hayas guardado. ¿Actualizar?')) return;
    location.reload();
  }
}
