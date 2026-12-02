import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AlmacenService } from './almacen.service';
import { Usuario, conduce, esEncargado, esGestion } from './modelos';

const K_TOKEN = 'gruasaro.token';
const K_USUARIO = 'gruasaro.usuario';

/** Sesión. El token se guarda en el móvil para poder seguir trabajando sin cobertura (dura SESION_DIAS). */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private almacen = inject(AlmacenService);

  readonly usuario = signal<Usuario | null>(leerUsuario());
  readonly gestion = computed(() => esGestion(this.usuario()));
  readonly encargado = computed(() => esEncargado(this.usuario()));
  readonly conductor = computed(() => conduce(this.usuario()));

  get token(): string | null { return localStorage.getItem(K_TOKEN); }

  async entrar(usuario: string, password: string) {
    const r = await firstValueFrom(this.http.post<{ token: string; usuario: Usuario }>('/api/auth/login', { usuario, password }));
    this.guardar(r.token, r.usuario);
    return r.usuario;
  }

  async cambiarPassword(actual: string, nueva: string) {
    const r = await firstValueFrom(this.http.post<{ token: string; usuario: Usuario }>('/api/auth/password', { actual, nueva }));
    this.guardar(r.token, r.usuario);
  }

  /** Refresca los datos del usuario cuando hay conexión (roles, camión habitual...). */
  async refrescar() {
    try {
      const u = await firstValueFrom(this.http.get<Usuario>('/api/auth/yo'));
      localStorage.setItem(K_USUARIO, JSON.stringify(u));
      this.usuario.set(u);
    } catch { /* sin conexión: se sigue con lo guardado */ }
  }

  async salir() {
    localStorage.removeItem(K_TOKEN);
    localStorage.removeItem(K_USUARIO);
    this.usuario.set(null);
    await this.almacen.limpiarCache();
    this.router.navigateByUrl('/entrar');
  }

  private guardar(token: string, u: Usuario) {
    localStorage.setItem(K_TOKEN, token);
    localStorage.setItem(K_USUARIO, JSON.stringify(u));
    this.usuario.set(u);
  }
}

function leerUsuario(): Usuario | null {
  try { return localStorage.getItem(K_TOKEN) ? JSON.parse(localStorage.getItem(K_USUARIO) || 'null') : null; }
  catch { return null; }
}
