import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { AlmacenService, Envio, Rechazo } from './almacen.service';
import { AuthService } from './auth.service';
import { textoError } from './util';

/**
 * Cola de envíos para trabajar sin cobertura.
 * Todo lo que se registra (fichajes, jornadas, albaranes...) pasa por aquí: se guarda primero en el móvil
 * y se envía en orden en cuanto hay conexión. El servidor ignora los reenvíos (cada registro lleva su id).
 */
@Injectable({ providedIn: 'root' })
export class SincroService {
  private http = inject(HttpClient);
  private almacen = inject(AlmacenService);
  private auth = inject(AuthService);
  private enMarcha = false;
  private repetir = false;   // se pidió enviar mientras ya se estaba enviando

  readonly pendientes = signal(0);
  readonly rechazos = signal<Rechazo[]>([]);
  readonly enLinea = signal(navigator.onLine);
  /** Se emite tras enviar algo, para que las pantallas recarguen datos del servidor. */
  readonly enviado = new Subject<void>();

  constructor() {
    addEventListener('online', () => { this.enLinea.set(true); this.enviar(); });
    addEventListener('offline', () => this.enLinea.set(false));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.enviar(); });
    setInterval(() => this.enviar(), 30_000);
    this.contar();
    this.enviar();
  }

  async registrar(e: Omit<Envio, 'creado' | 'intentos' | 'usuario'>) {
    const u = this.auth.usuario();
    if (!u) throw new Error('Sin sesión');
    await this.almacen.encolar({ ...e, usuario: u.id, creado: Date.now(), intentos: 0 });
    await this.contar();
    this.enviar();
  }

  async enviar(): Promise<void> {
    const yo = this.auth.usuario()?.id;
    if (!yo || !this.auth.token) return;
    if (this.enMarcha) { this.repetir = true; return; }
    this.enMarcha = true;
    this.repetir = false;
    let algo = false, parado = false;
    try {
      // Solo se envía lo de quien tiene la sesión abierta; lo de otro usuario espera a que vuelva a entrar.
      for (const e of (await this.almacen.cola()).filter(x => x.usuario === yo)) {
        try {
          await firstValueFrom(this.http.request(e.metodo, e.url, { body: e.cuerpo }));
          await this.almacen.quitar(e.id);
          algo = true;
        } catch (err) {
          const st = (err as HttpErrorResponse).status;
          if (st === 0 || st === 401 || st === 408 || st === 429 || st >= 500) {
            // Sin conexión, sesión caducada o servidor caído: se reintenta más tarde, sin alterar el orden.
            await this.almacen.actualizar({ ...e, intentos: e.intentos + 1 });
            this.enLinea.set(st !== 0 && navigator.onLine);
            parado = true;
            break;
          }
          // El servidor lo rechaza (dato incoherente): se aparta para revisarlo y se sigue con el resto.
          await this.almacen.rechazar({ ...e, error: textoError(err), rechazado: Date.now() });
          await this.almacen.quitar(e.id);
        }
      }
    } finally {
      this.enMarcha = false;
      await this.contar();
      if (algo) { this.enLinea.set(true); this.enviado.next(); }
      // Lo registrado durante el envío no estaba en la lista recorrida: otra pasada.
      if (this.repetir && !parado) this.enviar();
    }
  }

  /** Envíos de un tipo que aún no han llegado al servidor (para mostrarlos como «pendiente»). */
  async pendientesDe(url: string): Promise<Envio[]> {
    const yo = this.auth.usuario()?.id;
    return (await this.almacen.cola()).filter(e => e.usuario === yo && (e.url === url || e.url.startsWith(url)));
  }

  /** Tras entrar con otro usuario hay que recalcular lo pendiente. */
  refrescar() { this.contar(); this.enviar(); }

  async descartar(id: string) {
    await this.almacen.descartarRechazo(id);
    await this.contar();
  }

  private async contar() {
    const yo = this.auth.usuario()?.id;
    this.pendientes.set((await this.almacen.cola()).filter(x => x.usuario === yo).length);
    this.rechazos.set((await this.almacen.rechazos()).filter(x => x.usuario === yo));
  }
}
