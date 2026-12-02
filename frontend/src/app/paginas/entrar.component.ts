import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IconoComponent } from '../comun/icono.component';
import { AuthService } from '../core/auth.service';
import { textoError } from '../core/util';

const CLAVE_USUARIO = 'gruasaro.recordar-usuario';   // distinta de la sesión ('gruasaro.usuario')
const leer = () => {
  try { const v = localStorage.getItem(CLAVE_USUARIO) ?? ''; return /^[\w.@-]{1,60}$/.test(v) ? v : ''; } catch { return ''; }
};
const escribir = (v: string | null) => { try { v ? localStorage.setItem(CLAVE_USUARIO, v) : localStorage.removeItem(CLAVE_USUARIO); } catch { /* sin almacenamiento */ } };

@Component({
  selector: 'app-entrar',
  imports: [FormsModule, IconoComponent],
  template: `
  <div class="ent">
    <!-- Panel de marca (en el móvil, cabecera) -->
    <section class="ent-marca" aria-hidden="true">
      <div class="ent-rayas"></div>
      <div class="ent-logo"><img src="icons/logo.png" alt="" width="300" height="130"></div>
      <div class="ent-lema">
        <h2>Tu día de trabajo, en el bolsillo</h2>
        <ul>
          <li><span><app-icono nombre="fichajes" /></span>Ficha la jornada y el camión en un toque</li>
          <li><span><app-icono nombre="servicios" /></span>Albaranes con fotos y firma, aunque no haya cobertura</li>
          <li><span><app-icono nombre="flota" /></span>Portes, agenda y camiones en tiempo real</li>
        </ul>
      </div>
      <p class="ent-pie">Grúas Aro · Transportes de maquinaria · Albacete</p>
    </section>

    <!-- Formulario -->
    <section class="ent-form-zona">
      <form class="ent-form" [class.agitar]="agitar()" (ngSubmit)="entrar()" (animationend)="agitar.set(false)" novalidate>
        <h1>{{ saludo }}</h1>
        <p class="ent-sub">Entra con el usuario y la contraseña que te ha dado la empresa.</p>

        <label class="ent-campo" [class.lleno]="usuario">
          <span class="ent-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.6 3.8-5.6 7.5-5.6s6.7 2 7.5 5.6"/></svg></span>
          <input name="u" [(ngModel)]="usuario" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"
                 placeholder=" " required (input)="error.set('')">
          <span class="ent-etq">Usuario</span>
        </label>

        <label class="ent-campo" [class.lleno]="password">
          <span class="ent-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg></span>
          <input name="p" [type]="ver() ? 'text' : 'password'" [(ngModel)]="password" autocomplete="current-password" placeholder=" " required
                 (keyup)="mayus.set($any($event).getModifierState?.('CapsLock') ?? false)" (input)="error.set('')">
          <span class="ent-etq">Contraseña</span>
          <button type="button" class="ent-ojo" (click)="ver.set(!ver())" [attr.aria-label]="ver() ? 'Ocultar contraseña' : 'Ver contraseña'"
                  [attr.aria-pressed]="ver()" [title]="ver() ? 'Ocultar contraseña' : 'Ver contraseña'">
            @if (ver()) {
              <svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 6.2A9.9 9.9 0 0 1 12 6c5 0 8.5 4 9.5 6-.4.9-1.3 2.2-2.6 3.4M6.3 7.6C4.4 8.9 3.1 10.7 2.5 12c1 2 4.5 6 9.5 6 1.6 0 3-.4 4.3-1.1"/><path d="M9.9 10a3 3 0 0 0 4.2 4.2"/></svg>
            } @else {
              <svg viewBox="0 0 24 24"><path d="M2.5 12C3.5 10 7 6 12 6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6z"/><circle cx="12" cy="12" r="3"/></svg>
            }
          </button>
        </label>
        @if (mayus()) { <p class="ent-aviso">Las mayúsculas están activadas</p> }

        <label class="ent-recordar"><input type="checkbox" name="r" [(ngModel)]="recordar"> Recordar mi usuario en este dispositivo</label>

        @if (error()) { <p class="ent-error" role="alert">{{ error() }}</p> }
        @if (!enLinea()) { <p class="ent-aviso">Sin conexión. Para entrar hace falta conexión; después la app funciona sin cobertura.</p> }

        <button class="ent-boton" [disabled]="cargando() || !usuario || !password">
          @if (cargando()) { <span class="ent-giro" aria-hidden="true"></span>Entrando… } @else { Entrar }
        </button>
        <p class="ent-ayuda">¿Has olvidado la contraseña? Pide al encargado que te ponga una nueva.</p>
      </form>
    </section>
  </div>`,
})
export class EntrarComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  usuario = leer(); password = '';
  recordar = true;
  error = signal(''); cargando = signal(false);
  ver = signal(false); mayus = signal(false); agitar = signal(false);
  enLinea = signal(navigator.onLine);
  saludo = (() => { const h = new Date().getHours(); return h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches'; })();

  constructor() {
    addEventListener('online', () => this.enLinea.set(true));
    addEventListener('offline', () => this.enLinea.set(false));
  }

  async entrar() {
    if (!this.usuario || !this.password) return;
    this.error.set(''); this.cargando.set(true);
    try {
      const u = await this.auth.entrar(this.usuario.trim(), this.password);
      escribir(this.recordar ? this.usuario.trim() : null);
      this.router.navigateByUrl(u.debe_cambiar_password ? '/password' : '/');
    } catch (e) {
      this.error.set(textoError(e)); this.agitar.set(true);
    } finally {
      this.cargando.set(false);
    }
  }
}
