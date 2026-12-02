import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { textoError } from '../core/util';

@Component({
  selector: 'app-password',
  imports: [FormsModule],
  template: `
  <div class="acceso">
    <div class="acceso-marca">GRÚAS ARO</div>
    <form class="tarjeta" (ngSubmit)="guardar()">
      <h1>Elige tu contraseña</h1>
      @if (auth.usuario()?.debe_cambiar_password) {
        <p class="nota">Es tu primer acceso o el encargado te ha puesto una contraseña provisional. Cámbiala por una tuya.</p>
      }
      <label class="campo"><span>Contraseña actual</span>
        <input name="a" [type]="ver() ? 'text' : 'password'" [(ngModel)]="actual" autocomplete="current-password" required></label>
      <label class="campo"><span>Nueva contraseña</span>
        <input name="n" [type]="ver() ? 'text' : 'password'" [(ngModel)]="nueva" autocomplete="new-password" required>
        <small>Al menos 10 caracteres, con letras y números.</small></label>
      <label class="campo"><span>Repítela</span>
        <input name="r" [type]="ver() ? 'text' : 'password'" [(ngModel)]="repetida" autocomplete="new-password" required></label>
      <label class="check"><input type="checkbox" name="ver" [ngModel]="ver()" (ngModelChange)="ver.set($event)"> Ver las contraseñas</label>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <button class="btn primario bloque" [disabled]="cargando()">Guardar</button>
    </form>
  </div>`,
})
export class PasswordComponent {
  auth = inject(AuthService);
  private router = inject(Router);
  actual = ''; nueva = ''; repetida = '';
  error = signal(''); cargando = signal(false); ver = signal(false);

  constructor() { if (!this.auth.usuario()) this.router.navigateByUrl('/entrar'); }

  async guardar() {
    this.error.set('');
    if (this.nueva !== this.repetida) { this.error.set('Las contraseñas no coinciden'); return; }
    this.cargando.set(true);
    try {
      await this.auth.cambiarPassword(this.actual, this.nueva);
      this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(textoError(e));
    } finally {
      this.cargando.set(false);
    }
  }
}
