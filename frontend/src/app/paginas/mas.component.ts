import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SECCIONES } from '../secciones';
import { MaestrosService } from '../core/maestros.service';
import { IconoComponent } from '../comun/icono.component';
import { AuthService } from '../core/auth.service';

/** En el móvil, las secciones que no caben en la barra inferior. */
@Component({
  selector: 'app-mas',
  imports: [RouterLink, IconoComponent],
  template: `
  <h1 class="titulo">Más</h1>
  <div class="lista">@for (s of secciones(); track s.ruta) {
    <a class="item" [routerLink]="s.ruta"><span class="ico"><app-icono [nombre]="s.icono" [tam]="22" /></span><div class="crece"><div class="t">{{ s.texto }}</div><div class="s">{{ s.desc }}</div></div><span class="nota">›</span></a> }</div>`,
})
export class MasComponent {
  private auth = inject(AuthService);
  private m = inject(MaestrosService);
  secciones = () => SECCIONES(this.auth.usuario(), this.m.fichajes()).slice(4);
}
