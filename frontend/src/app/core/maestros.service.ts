import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { DatosService } from './datos.service';
import { Cliente, Empresa, Usuario, Vehiculo } from './modelos';

/** Clientes, camiones, equipo y datos de empresa, con copia en el móvil para usarlos sin cobertura. */
@Injectable({ providedIn: 'root' })
export class MaestrosService {
  private datos = inject(DatosService);
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  readonly clientes = signal<Cliente[]>([]);
  readonly vehiculos = signal<Vehiculo[]>([]);
  readonly usuarios = signal<Usuario[]>([]);
  readonly empresa = signal<Empresa | null>(null);

  readonly clientesActivos = computed(() => this.clientes().filter(c => c.activo).sort((a, b) => a.nombre.localeCompare(b.nombre)));
  readonly vehiculosActivos = computed(() => this.vehiculos().filter(v => v.activo));
  /** Registro de jornada (fichajes) encendido en la empresa. Apagado de momento. */
  readonly fichajes = computed(() => !!this.empresa()?.fichajes_activo);
  readonly conductores = computed(() => this.usuarios().filter(u => u.activo && u.roles.includes('conductor')));

  /** Opciones listas para los selectores. */
  readonly opcVehiculos = computed(() => this.vehiculosActivos().map(v => ({ valor: v.id, texto: v.nombre,
    detalle: [v.matricula && v.matricula !== v.nombre ? v.matricula : null, [v.marca, v.modelo].filter(Boolean).join(' ') || v.tipo].filter(Boolean).join(' · ') || null })));
  readonly opcConductores = computed(() => this.conductores().map(u => ({ valor: u.id, texto: u.nombre })));
  /** Camión habitual de un usuario (el asignado en Equipo), si sigue activo. */
  camionDe(usuarioId: string | null | undefined) { const v = this.usuario(usuarioId)?.vehiculo_id; return v && this.vehiculosActivos().some(x => x.id === v) ? v : ''; }
  readonly opcClientes = computed(() => this.clientesActivos().map(c => ({ valor: c.id, texto: c.nombre,
    detalle: [c.poblacion, c.cif].filter(Boolean).join(' · ') || null })));

  async cargar() {
    const t = <T>(url: string, clave: string, s: (v: T) => void) => this.datos.obtener<T>(url, clave).then(r => s(r.datos)).catch(() => {});
    await Promise.all([
      t<Cliente[]>('/api/clientes', 'clientes', v => this.clientes.set(v)),
      t<Vehiculo[]>('/api/vehiculos', 'vehiculos', v => this.vehiculos.set(v)),
      t<Usuario[]>('/api/usuarios', 'usuarios', v => this.usuarios.set(v)),
      t<Empresa>('/api/empresa', 'empresa', v => this.empresa.set(v)),
    ]);
  }

  cliente(id: string | null | undefined) { return this.clientes().find(c => c.id === id); }
  vehiculo(id: string | null | undefined) { return this.vehiculos().find(v => v.id === id); }
  usuario(id: string | null | undefined) { return this.usuarios().find(u => u.id === id); }
  nombreCliente(id: string | null | undefined) { return this.cliente(id)?.nombre ?? 'Cliente'; }
  nombreVehiculo(id: string | null | undefined) {
    const v = this.vehiculo(id); if (!v) return '—';
    // Si el camión se llama como su matrícula (lo normal), no se repite
    return !v.matricula || v.nombre.replace(/[\s-]/g, '').toUpperCase() === v.matricula ? v.nombre : `${v.nombre} (${v.matricula})`;
  }
  nombreUsuario(id: string | null | undefined) { return this.usuario(id)?.nombre ?? '—'; }

  /** Importe según la tarifa del cliente (el servidor hace el mismo cálculo al guardar el albarán). */
  tarifa(clienteId: string, km: number, horas: number): number {
    const c = this.cliente(clienteId); if (!c) return 0;
    return Math.round((+c.tarifa_servicio + km * +c.tarifa_km + horas * +c.tarifa_hora) * 100) / 100;
  }

  /** Alta de cliente (necesita conexión). */
  async crearCliente(body: Partial<Cliente>, forzar = false): Promise<Cliente> {
    const c = await firstValueFrom(this.http.post<Cliente>(`/api/clientes${forzar ? '?forzar=true' : ''}`, body));
    this.clientes.update(l => [...l, c]);
    await this.datos.guardarCopia('clientes', this.clientes());
    return c;
  }

  get yo() { return this.auth.usuario(); }
}
