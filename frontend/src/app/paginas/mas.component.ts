import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SECCIONES } from '../secciones';
import { AuthService } from '../core/auth.service';

/** En el móvil, las secciones que no caben en la barra inferior. */
@Component({
  selector: 'app-mas',
  imports: [RouterLink],
  template: `
  <h1 class="titulo">Más</h1>
  <div class="lista">@for (s of secciones(); track s.ruta) {
    <a class="item" [routerLink]="s.ruta"><span class="ico">{{ s.icono }}</span><div class="crece"><div class="t">{{ s.texto }}</div><div class="s">{{ s.desc }}</div></div><span class="nota">›</span></a> }</div>`,
})
export class MasComponent {
  private auth = inject(AuthService);
  secciones = () => SECCIONES(this.auth.usuario()).slice(4);
}
