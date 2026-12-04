import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { MaestrosService } from '../core/maestros.service';
import { Empresa } from '../core/modelos';
import { comprimirImagen, textoError } from '../core/util';

@Component({
  selector: 'app-ajustes',
  imports: [FormsModule],
  template: `
  <h1 class="titulo">Ajustes</h1>
  @if (e(); as e) {
    <form class="tarjeta" (ngSubmit)="guardar()">
      <h2 class="sub">Datos de la empresa</h2>
      <label class="campo"><span>Nombre comercial</span><input name="nc" [(ngModel)]="e.nombre_comercial" required></label>
      <div class="dos">
        <label class="campo"><span>Razón social</span><input name="ti" [(ngModel)]="e.titular"></label>
        <label class="campo"><span>NIF</span><input name="nif" [(ngModel)]="e.nif"></label>
      </div>
      <label class="campo"><span>Dirección fiscal</span><input name="dir" [(ngModel)]="e.direccion"></label>
      <label class="campo"><span>Apartado de correos</span><input name="ap" [(ngModel)]="e.apartado"></label>
      <div class="dos">
        <label class="campo"><span>Teléfonos</span><input name="tel" [(ngModel)]="e.telefono" maxlength="30" placeholder="677 291 587 · 690 130 789"></label>
        <label class="campo"><span>Email</span><input name="em" type="email" [(ngModel)]="e.email"></label>
      </div>
      <div class="dos">
        <label class="campo"><span>IVA (%)</span><input name="iva" type="number" step="0.01" [(ngModel)]="e.iva_pct"></label>
        <label class="campo"><span>Retención IRPF (%)</span><input name="ret" type="number" step="0.01" [(ngModel)]="e.retencion_pct"></label>
      </div>
      <p class="nota">La retención depende del régimen fiscal de la empresa: confírmala con la gestoría. Jornada ordinaria para las horas extra: {{ e.jornada_diaria_horas }} h al día (se cambia en el servidor).</p>
      <h2 class="sub">Registro de jornada</h2>
      <label class="check"><input type="checkbox" name="fich" [(ngModel)]="e.fichajes_activo"> Usar fichajes (entrada, pausas y salida)</label>
      <p class="nota">Apagado, nadie ve el botón de fichar ni la sección de Fichajes; la jornada con el camión (km de salida y cierre) sigue funcionando.
        Lo ya fichado no se borra.</p>
      @if (msg()) { <p class="nota">{{ msg() }}</p> }
      <button class="btn primario" [disabled]="!auth.gestion()">Guardar</button>
    </form>
    <section class="tarjeta">
      <h2 class="sub">Logo</h2>
      @if (logo()) { <img [src]="logo()" alt="Logo de Grúas Aro" class="logo-prev"> } @else { <p class="nota">Sin logo: los PDF llevan el rótulo «GRUAS ARO» dibujado.</p> }
      <label class="btn">Subir logo (JPG o PNG)<input type="file" accept="image/png,image/jpeg" class="oculto" (change)="subirLogo($event)"></label>
    </section>
  }`,
})
export class AjustesComponent {
  auth = inject(AuthService); private m = inject(MaestrosService); private http = inject(HttpClient);
  e = signal<Empresa | null>(null); msg = signal(''); logo = signal<string | null>(null);
  constructor() { this.cargar(); }
  async cargar() {
    await this.m.cargar(); const e = this.m.empresa(); this.e.set(e ? { ...e } : null);
    this.logo.set(e?.tiene_logo ? `/api/empresa/logo?v=${Date.now()}` : null);
  }
  async guardar() {
    try { const r = await firstValueFrom(this.http.put<Empresa>('/api/empresa', this.e())); this.m.empresa.set(r); this.msg.set('Guardado'); }
    catch (er) { this.msg.set(textoError(er)); }
  }
  async subirLogo(ev: Event) {
    const inp = ev.target as HTMLInputElement; const f = inp.files?.[0]; inp.value = ''; if (!f) return;
    try { const d = await comprimirImagen(f, 800, 0.9); await firstValueFrom(this.http.put('/api/empresa/logo', { imagen: d })); this.cargar(); }
    catch (er) { this.msg.set(textoError(er)); }
  }
}
