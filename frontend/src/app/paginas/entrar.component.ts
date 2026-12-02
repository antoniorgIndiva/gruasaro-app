import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { textoError } from '../core/util';

@Component({
  selector: 'app-entrar',
  imports: [FormsModule],
  template: `
  <div class="acceso">
    @if (conLogo()) {
      <div class="acceso-logo"><img src="/api/empresa/logo" alt="Grúas Aro" (error)="conLogo.set(false)"><small>Transportes de maquinaria</small></div>
    } @else { <div class="acceso-marca">GRÚAS ARO<small>Transportes de maquinaria</small></div> }
    <form class="tarjeta" (ngSubmit)="entrar()">
      <h1>Entrar</h1>
      <label class="campo"><span>Usuario</span>
        <input name="u" [(ngModel)]="usuario" autocomplete="username" autocapitalize="none" required></label>
      <label class="campo"><span>Contraseña</span>
        <input name="p" type="password" [(ngModel)]="password" autocomplete="current-password" required></label>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <button class="btn primario bloque" [disabled]="cargando()">{{ cargando() ? 'Entrando…' : 'Entrar' }}</button>
      <p class="nota">¿Has olvidado la contraseña? Pide al encargado que te ponga una nueva.</p>
    </form>
  </div>`,
})
export class EntrarComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  usuario = ''; password = '';
  error = signal(''); cargando = signal(false);
  conLogo = signal(true);

  async entrar() {
    this.error.set(''); this.cargando.set(true);
    try {
      const u = await this.auth.entrar(this.usuario.trim(), this.password);
      this.router.navigateByUrl(u.debe_cambiar_password ? '/password' : '/');
    } catch (e) {
      this.error.set(textoError(e));
    } finally {
      this.cargando.set(false);
    }
  }
}
