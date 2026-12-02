import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IconoComponent } from './comun/icono.component';
import { AuthService } from './core/auth.service';
import { SincroService } from './core/sincro.service';
import { MaestrosService } from './core/maestros.service';
import { SECCIONES } from './secciones';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconoComponent],
  template: `
  <!-- Escritorio: barra lateral fija -->
  <aside class="lateral" aria-label="Menú principal">
    @if (conLogo()) {
      <a routerLink="/" class="lat-logo" aria-label="Grúas Aro, inicio"><img src="icons/logo.png" alt="Grúas Aro" width="300" height="130" (error)="conLogo.set(false)"></a>
    } @else { <a routerLink="/" class="lat-marca">Grúas Aro<small>Transportes de maquinaria</small></a> }
    <nav class="lat-nav">
      @for (s of secciones(); track s.ruta) {
        <a [routerLink]="s.ruta" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: s.ruta === '/' }">
          <app-icono [nombre]="s.icono" />{{ s.texto }}</a>
      }
    </nav>
    <div class="lat-pie">
      @if (sincro.pendientes()) {
        <button class="lat-envio" (click)="sincro.enviar()"><app-icono nombre="nube" [tam]="18" />{{ sincro.pendientes() }} sin enviar</button>
      }
      <div class="lat-usuario">
        <span class="avatar" aria-hidden="true">{{ iniciales() }}</span>
        <div class="crece"><b>{{ auth.usuario()?.nombre }}</b><small>{{ rolTexto() }}</small></div>
        <button class="lat-salir" (click)="salir()" title="Salir" aria-label="Salir"><app-icono nombre="salir" [tam]="18" /></button>
      </div>
    </div>
  </aside>

  <!-- Móvil: cabecera -->
  <header class="top">
    <div class="top-in">
      <a routerLink="/" class="marca">Grúas Aro<small>{{ auth.usuario()?.nombre }}</small></a>
      @if (sincro.pendientes()) {
        <button class="estado-envio" (click)="sincro.enviar()" title="Enviar ahora">{{ sincro.pendientes() }} sin enviar</button>
      }
      <button class="salir" (click)="salir()">Salir</button>
    </div>
    <div class="franja"></div>
  </header>

  <div class="area">
    @if (!sincro.enLinea()) {
      <div class="aviso">Sin cobertura. Puedes seguir trabajando: lo que guardes se enviará solo al recuperar la señal.</div>
    }
    @for (r of sincro.rechazos(); track r.id) {
      <div class="aviso malo">
        <b>No se ha podido guardar «{{ r.descripcion }}»:</b> {{ r.error }}
        <button class="enlace" (click)="sincro.descartar(r.id)">Entendido</button>
      </div>
    }
    <main><router-outlet /></main>
  </div>

  <nav class="menu movil" aria-label="Secciones">
    @for (s of principales(); track s.ruta) {
      <a [routerLink]="s.ruta" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: s.ruta === '/' }"><app-icono [nombre]="s.icono" [tam]="22" />{{ s.texto }}</a>
    }
    @if (secciones().length > 5) { <a routerLink="/mas" routerLinkActive="activo"><app-icono nombre="mas" [tam]="22" />Más</a> }
  </nav>
  `,
})
export class ShellComponent {
  auth = inject(AuthService);
  sincro = inject(SincroService);
  conLogo = signal(true);

  private m = inject(MaestrosService);
  secciones = computed(() => SECCIONES(this.auth.usuario(), this.m.fichajes()));
  principales = computed(() => this.secciones().length > 5 ? this.secciones().slice(0, 4) : this.secciones());
  iniciales = computed(() => (this.auth.usuario()?.nombre ?? '').replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase());
  rolTexto = computed(() => {
    const r = this.auth.usuario()?.roles ?? [];
    return r.includes('encargado') ? 'Encargado' : r.includes('oficina') ? 'Oficina' : 'Conductor';
  });

  constructor() {
    this.auth.refrescar().then(() => { this.sincro.refrescar(); this.m.cargar(); });
  }

  salir() {
    if (this.sincro.pendientes() && !confirm(`Hay ${this.sincro.pendientes()} registros sin enviar. Se quedarán guardados en este dispositivo y se enviarán cuando vuelvas a entrar. ¿Salir?`)) return;
    this.auth.salir();
  }
}
