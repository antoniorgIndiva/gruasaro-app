import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class AppComponent {
  constructor() {
    // Cuando hay una versión nueva de la app, se recarga al volver a abrirla.
    const sw = inject(SwUpdate);
    if (sw.isEnabled) {
      sw.versionUpdates.subscribe(e => { if (e.type === 'VERSION_READY') document.location.reload(); });
      setInterval(() => sw.checkForUpdate().catch(() => {}), 30 * 60_000);
    }
  }
}
