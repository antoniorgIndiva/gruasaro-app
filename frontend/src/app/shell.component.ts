import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { SincroService } from './core/sincro.service';
import { SECCIONES } from './secciones';


@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
  <header class="top">
    <div class="top-in">
      <a routerLink="/" class="marca">Grúas Aro<small>{{ auth.usuario()?.nombre }}</small></a>
      @if (sincro.pendientes()) {
        <button class="estado-envio" (click)="sincro.enviar()" [title]="'Enviar ahora'">{{ sincro.pendientes() }} sin enviar</button>
      }
      <button class="salir" (click)="salir()">Salir</button>
    </div>
    <div class="franja"></div>
  </header>

  @if (!sincro.enLinea()) {
    <div class="aviso">Sin cobertura. Puedes seguir trabajando: lo que guardes se enviará solo al recuperar la señal.</div>
  }
  @for (r of sincro.rechazos(); track r.id) {
    <div class="aviso malo">
      <b>No se ha podido guardar «{{ r.descripcion }}»:</b> {{ r.error }}
      <button class="enlace" (click)="sincro.descartar(r.id)">Entendido</button>
    </div>
  }

  <div class="cuerpo">
    <nav class="menu escritorio" aria-label="Secciones">
      @for (s of secciones(); track s.ruta) {
        <a [routerLink]="s.ruta" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: s.ruta === '/' }"><span class="ico" aria-hidden="true">{{ s.icono }}</span>{{ s.texto }}</a>
      }
    </nav>
    <nav class="menu movil" aria-label="Secciones">
      @for (s of principales(); track s.ruta) {
        <a [routerLink]="s.ruta" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: s.ruta === '/' }"><span class="ico" aria-hidden="true">{{ s.icono }}</span>{{ s.texto }}</a>
      }
      @if (secciones().length > 5) { <a routerLink="/mas" routerLinkActive="activo"><span class="ico" aria-hidden="true">☰</span>Más</a> }
    </nav>
    <main><router-outlet /></main>
  </div>
  `,
})
export class ShellComponent {
  auth = inject(AuthService);
  sincro = inject(SincroService);

  secciones = computed(() => SECCIONES(this.auth.usuario()));
  principales = computed(() => this.secciones().length > 5 ? this.secciones().slice(0, 4) : this.secciones());

  constructor() {
    this.auth.refrescar().then(() => this.sincro.refrescar());
  }

  salir() {
    if (this.sincro.pendientes() && !confirm(`Hay ${this.sincro.pendientes()} registros sin enviar. Se quedarán guardados en este móvil y se enviarán cuando vuelvas a entrar. ¿Salir?`)) return;
    this.auth.salir();
  }
}
