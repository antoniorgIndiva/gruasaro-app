import { DesplegableComponent } from '../comun/desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { Rol, Usuario, Vehiculo } from '../core/modelos';
import { diasHasta, textoError } from '../core/util';

interface FormUsuario {
  id?: string; usuario: string; nombre: string; roles: Record<Rol, boolean>; password: string;
  vehiculo_id: string; telefono: string; carnet: string; cap: string; tarjeta_tacografo: string; apto_medico: string;
}

@Component({
  selector: 'app-equipo',
  imports: [FormsModule, DesplegableComponent],
  template: `
  <div class="fila entre"><h1 class="titulo">Equipo</h1>
    @if (auth.encargado()) { <button class="btn primario" (click)="abrir()">Añadir</button> }</div>

  <div class="lista">
    @for (u of usuarios(); track u.id) {
      <button class="item" (click)="abrir(u)" [disabled]="!auth.encargado()" [class.apagado]="!u.activo">
        <div class="crece">
          <div class="t">{{ u.nombre }} <span class="nota">· {{ u.usuario }}</span></div>
          <div class="s">{{ rolesTexto(u) }}{{ u.vehiculo_id ? ', ' + camion(u.vehiculo_id) : '' }}{{ u.activo ? '' : ', de baja' }}</div>
        </div>
        @if (aviso(u); as a) { <span class="pill" [class.malo]="a.malo" [class.aviso-p]="!a.malo">{{ a.texto }}</span> }
      </button>
    }
  </div>

  @if (form(); as f) {
    <div class="hoja-fondo">
      <form class="hoja" (ngSubmit)="guardar()">
        <div class="hoja-cab"><h2>{{ f.id ? 'Editar ' + f.nombre : 'Nuevo usuario' }}</h2><button type="button" class="x" (click)="form.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Nombre</span><input name="n" [(ngModel)]="f.nombre" required></label>
        @if (!f.id) {
          <label class="campo"><span>Usuario de acceso</span><input name="u" [(ngModel)]="f.usuario" autocapitalize="none" required placeholder="ej. daniel"></label>
          <label class="campo"><span>Contraseña provisional</span><input name="p" [(ngModel)]="f.password" required>
            <small>Al menos 10 caracteres con letras y números. La cambiará la primera vez que entre.</small></label>
        }
        <div class="campo"><span>Roles</span>
          <label class="check"><input type="checkbox" name="rc" [(ngModel)]="f.roles.conductor"> Conductor</label>
          <label class="check"><input type="checkbox" name="re" [(ngModel)]="f.roles.encargado"> Encargado</label>
          <label class="check"><input type="checkbox" name="ro" [(ngModel)]="f.roles.oficina"> Oficina</label>
        </div>
        <div class="dos">
          <label class="campo"><span>Camión habitual</span>
            <app-desplegable name="v" [(ngModel)]="f.vehiculo_id" [opciones]="opcVehiculos()" vacio="Ninguno" etiqueta="Camión habitual" /></label>
          <label class="campo"><span>Teléfono</span><input name="t" type="tel" [(ngModel)]="f.telefono"></label>
        </div>
        <h3>Caducidades</h3>
        <div class="dos">
          <label class="campo"><span>Carnet</span><input name="c1" type="date" [(ngModel)]="f.carnet"></label>
          <label class="campo"><span>CAP</span><input name="c2" type="date" [(ngModel)]="f.cap"></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Tarjeta de tacógrafo</span><input name="c3" type="date" [(ngModel)]="f.tarjeta_tacografo"></label>
          <label class="campo"><span>Apto médico</span><input name="c4" type="date" [(ngModel)]="f.apto_medico"></label>
        </div>
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primario bloque">Guardar</button>
        @if (f.id) {
          <div class="acciones">
            <button type="button" class="btn" (click)="nuevaPassword()">Poner contraseña provisional</button>
            <button type="button" class="btn peligro" (click)="cambiarActivo()">{{ actual()?.activo ? 'Dar de baja' : 'Reactivar' }}</button>
          </div>
        }
      </form>
    </div>
  }`,
})
export class EquipoComponent {
  auth = inject(AuthService);
  private http = inject(HttpClient);
  private datos = inject(DatosService);

  usuarios = signal<Usuario[]>([]);
  vehiculos = signal<Vehiculo[]>([]);
  opcVehiculos = computed(() => this.vehiculos().filter(v => v.activo && v.tipo !== 'Góndola o semirremolque').map(v => ({ valor: v.id, texto: v.nombre, detalle: v.matricula && v.matricula !== v.nombre ? v.matricula : null })));
  form = signal<FormUsuario | null>(null);
  actual = signal<Usuario | null>(null);
  error = signal('');

  constructor() { this.cargar(); }

  async cargar() {
    try {
      this.usuarios.set((await this.datos.obtener<Usuario[]>('/api/usuarios', 'usuarios')).datos
        .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre)));
      this.vehiculos.set((await this.datos.obtener<Vehiculo[]>('/api/vehiculos', 'vehiculos')).datos);
    } catch { /* sin conexión y sin copia */ }
  }

  rolesTexto(u: Usuario) { return u.roles.map(r => ({ encargado: 'Encargado', oficina: 'Oficina', conductor: 'Conductor' })[r]).join(' y '); }
  camion(id: string) { return this.vehiculos().find(v => v.id === id)?.nombre ?? ''; }

  aviso(u: Usuario): { texto: string; malo: boolean } | null {
    let peor: { texto: string; malo: boolean; d: number } | null = null;
    for (const [k, n] of [['carnet', 'Carnet'], ['cap', 'CAP'], ['tarjeta_tacografo', 'Tarjeta tacógrafo'], ['apto_medico', 'Apto médico']] as const) {
      const d = diasHasta(u[k]);
      if (d == null || d > 30) continue;
      const a = { texto: d < 0 ? `${n} caducado` : `${n}: ${d} días`, malo: d < 0, d };
      if (!peor || d < peor.d) peor = a;
    }
    return peor;
  }

  abrir(u?: Usuario) {
    this.error.set(''); this.actual.set(u ?? null);
    this.form.set({
      id: u?.id, usuario: u?.usuario ?? '', nombre: u?.nombre ?? '', password: '',
      roles: { conductor: u ? u.roles.includes('conductor') : true, encargado: !!u?.roles.includes('encargado'), oficina: !!u?.roles.includes('oficina') },
      vehiculo_id: u?.vehiculo_id ?? '', telefono: u?.telefono ?? '', carnet: u?.carnet ?? '', cap: u?.cap ?? '', tarjeta_tacografo: u?.tarjeta_tacografo ?? '', apto_medico: u?.apto_medico ?? '',
    });
  }

  async guardar() {
    const f = this.form()!; this.error.set('');
    const roles = (Object.keys(f.roles) as Rol[]).filter(r => f.roles[r]);
    if (!roles.length) { this.error.set('Elige al menos un rol'); return; }
    const comun = { nombre: f.nombre.trim(), roles, vehiculo_id: f.vehiculo_id || null, telefono: f.telefono || null,
      carnet: f.carnet || null, cap: f.cap || null, tarjeta_tacografo: f.tarjeta_tacografo || null, apto_medico: f.apto_medico || null };
    try {
      if (f.id) await firstValueFrom(this.http.patch(`/api/usuarios/${f.id}`, comun));
      else await firstValueFrom(this.http.post('/api/usuarios', { ...comun, usuario: f.usuario.trim().toLowerCase(), password: f.password }));
      this.form.set(null); this.cargar();
    } catch (e) { this.error.set(textoError(e)); }
  }

  async nuevaPassword() {
    const f = this.form()!;
    const pw = prompt(`Contraseña provisional para ${f.nombre} (al menos 10 caracteres, letras y números). Cerrará su sesión en todos sus dispositivos.`);
    if (!pw) return;
    try { await firstValueFrom(this.http.post(`/api/usuarios/${f.id}/password`, { password: pw })); alert('Hecho. Dásela en persona: tendrá que cambiarla al entrar.'); }
    catch (e) { this.error.set(textoError(e)); }
  }

  async cambiarActivo() {
    const u = this.actual(); if (!u) return;
    if (u.activo && !confirm(`¿Dar de baja a ${u.nombre}? Dejará de poder entrar al momento. Sus fichajes y registros se conservan.`)) return;
    try { await firstValueFrom(this.http.patch(`/api/usuarios/${u.id}`, { activo: !u.activo })); this.form.set(null); this.cargar(); }
    catch (e) { this.error.set(textoError(e)); }
  }
}
