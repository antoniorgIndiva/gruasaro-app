import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { EstadoServidor, TipoFichaje, Usuario } from '../core/modelos';
import { SincroService } from '../core/sincro.service';
import { TrabajoService, UltimoKm } from '../core/trabajo.service';
import { fechaCorta, fechaLarga, diaLocal, hhmm, minutos, textoError } from '../core/util';

@Component({
  selector: 'app-hoy',
  imports: [FormsModule],
  template: `
  <p class="fecha">{{ hoy }}</p>
  <h1 class="titulo">Hola, {{ nombre() }}</h1>
  @if (t.copia()) { <p class="nota">Mostrando los últimos datos guardados en el móvil.</p> }

  @if (auth.conductor()) {
    <!-- Registro de jornada -->
    <section class="tarjeta">
      <div class="fila entre">
        <div>
          <div class="nota">Registro de jornada</div>
          <div class="ruta">{{ textoEstado() }}</div>
        </div>
        <div class="derecha"><div class="reloj">{{ horas() }}</div><div class="nota">trabajado hoy</div></div>
      </div>
      <div class="acciones">
        @for (tipo of t.posibles(); track tipo) {
          <button class="btn" [class.primario]="tipo === 'entrada' || tipo === 'reanudar'" [class.oscuro]="tipo === 'salida'"
                  (click)="fichar(tipo)" [disabled]="ocupado()">{{ etiquetas[tipo] }}</button>
        }
      </div>
      @if (t.fichajes().length) {
        <div class="marcas">
          @for (f of t.fichajes(); track f.id) {
            <span class="mf" [class.pend]="f.pendiente" [class.anul]="f.anulado">{{ et(f.tipo) }} {{ hhmm(f.ts) }}</span>
          }
        </div>
      }
    </section>

    <!-- Jornada con camión -->
    @if (t.jornada(); as j) {
      <section class="tarjeta jornada">
        <div class="fila entre">
          <div>
            <div class="ruta">{{ nombreVehiculo(j.vehiculo_id) }}</div>
            <div class="nota">Salida a las {{ hhmm(j.inicio) }} con {{ j.km_inicio.toLocaleString('es-ES') }} km</div>
          </div>
          <span class="pill" [class.ok]="!j.pendiente" [class.aviso-p]="j.pendiente">{{ j.pendiente ? 'Sin enviar' : 'En jornada' }}</span>
        </div>
        <div class="acciones"><button class="btn" (click)="abrirCierre()">Cerrar jornada</button></div>
      </section>
    } @else {
      <section class="tarjeta jornada">
        <div class="ruta">Aún no has empezado la jornada con el camión</div>
        <p class="nota">Elige el camión: los kilómetros de salida se toman del último cierre.</p>
        <button class="btn primario bloque" (click)="abrirInicio()">Empezar jornada</button>
      </section>
    }
  }

  @if (auth.gestion()) {
    <h3>El equipo hoy</h3>
    @if (equipo().length) {
      <div class="lista">
        @for (e of equipo(); track e.u.id) {
          <div class="item">
            <div class="crece"><div class="t">{{ e.u.nombre }}</div><div class="s">{{ e.texto }}</div></div>
            <span class="pill" [class.ok]="e.estado === 'trabajando'" [class.aviso-p]="e.estado === 'pausa'">{{ e.etiqueta }}</span>
          </div>
        }
      </div>
    } @else { <p class="nota">Sin datos del equipo (hace falta conexión).</p> }
  }

  <!-- Hoja: empezar jornada -->
  @if (hoja() === 'inicio') {
    <div class="hoja-fondo" (click)="cerrarHoja($event)">
      <form class="hoja" (ngSubmit)="empezar()">
        <div class="hoja-cab"><h2>Empezar jornada</h2><button type="button" class="x" (click)="hoja.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Camión</span>
          <select name="v" [(ngModel)]="vehiculoId" (ngModelChange)="cambiarVehiculo()" required>
            <option value="">Elige camión</option>
            @for (v of t.vehiculos(); track v.id) { <option [value]="v.id">{{ v.nombre }}{{ v.matricula ? ' (' + v.matricula + ')' : '' }}</option> }
          </select></label>
        @if (ultimo()?.km != null && !editarKm()) {
          <div class="aviso info">
            Sales con {{ ultimo()!.km!.toLocaleString('es-ES') }} km, los del último cierre ({{ fechaCorta(ultimo()!.fecha) }}{{ ultimo()!.conductor ? ', ' + ultimo()!.conductor : '' }}).
            <button type="button" class="enlace" (click)="editarKm.set(true)">No coincide</button>
          </div>
        } @else if (vehiculoId) {
          <label class="campo"><span>Kilómetros al salir</span>
            <input name="km" type="number" inputmode="numeric" min="0" [(ngModel)]="km" required></label>
        }
        @if (t.estado().estado === 'fuera') {
          <label class="check"><input type="checkbox" name="fe" [(ngModel)]="ficharTambien"> Fichar también la entrada</label>
        }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primario bloque" [disabled]="ocupado()">Empezar jornada</button>
      </form>
    </div>
  }

  <!-- Hoja: cerrar jornada -->
  @if (hoja() === 'cierre') {
    <div class="hoja-fondo" (click)="cerrarHoja($event)">
      <form class="hoja" (ngSubmit)="cerrar()">
        <div class="hoja-cab"><h2>Cerrar jornada</h2><button type="button" class="x" (click)="hoja.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Kilómetros al llegar</span>
          <input name="kf" type="number" inputmode="numeric" [min]="t.jornada()?.km_inicio ?? 0" [(ngModel)]="kmFin" required>
          <small>Salida: {{ t.jornada()?.km_inicio?.toLocaleString('es-ES') }} km</small></label>
        <div class="dos">
          <label class="campo"><span>Gasoil (€)</span><input name="g" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="gasoil"></label>
          <label class="campo"><span>Peajes (€)</span><input name="p" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="peajes"></label>
        </div>
        <label class="campo"><span>Incidencias</span><textarea name="o" [(ngModel)]="observaciones" placeholder="Averías, esperas, lo que la oficina deba saber"></textarea></label>
        @if (t.estado().estado !== 'fuera') {
          <label class="check"><input type="checkbox" name="fs" [(ngModel)]="ficharTambien"> Fichar también la salida</label>
        }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn oscuro bloque" [disabled]="ocupado()">Cerrar jornada</button>
      </form>
    </div>
  }`,
})
export class HoyComponent implements OnDestroy {
  auth = inject(AuthService);
  t = inject(TrabajoService);
  private datos = inject(DatosService);
  private sincro = inject(SincroService);
  private sub: Subscription;

  hoy = fechaLarga(diaLocal());
  hhmm = hhmm; fechaCorta = fechaCorta;
  etiquetas: Record<TipoFichaje, string> = { entrada: 'Fichar entrada', pausa: 'Pausa', reanudar: 'Volver de la pausa', salida: 'Fichar salida' };
  cortas: Record<string, string> = { entrada: 'Entrada', pausa: 'Pausa', reanudar: 'Vuelta', salida: 'Salida' };
  et = (t: string) => this.cortas[t] ?? t;

  nombre = computed(() => (this.auth.usuario()?.nombre ?? '').split(' ')[0]);
  horas = computed(() => minutos(this.t.minutosHoy()).replace(' min', ''));
  textoEstado = computed(() => {
    const e = this.t.estado();
    if (e.estado === 'trabajando') return `Trabajando desde las ${hhmm(e.desde)}`;
    if (e.estado === 'pausa') return `En pausa desde las ${hhmm(e.desde)}`;
    return e.desde ? `Salida fichada a las ${hhmm(e.desde)}` : 'Sin fichar hoy';
  });

  hoja = signal<'inicio' | 'cierre' | null>(null);
  ocupado = signal(false);
  error = signal('');
  ultimo = signal<UltimoKm | null>(null);
  editarKm = signal(false);
  vehiculoId = ''; km: number | null = null; ficharTambien = true;
  kmFin: number | null = null; gasoil: number | null = null; peajes: number | null = null; observaciones = '';

  equipo = signal<{ u: Usuario; estado: string; etiqueta: string; texto: string }[]>([]);

  constructor() {
    this.cargar();
    this.sub = this.sincro.enviado.subscribe(() => this.cargarEquipo());
  }
  ngOnDestroy() { this.sub.unsubscribe(); }

  async cargar() {
    await this.t.cargar();
    this.cargarEquipo();
  }

  async cargarEquipo() {
    if (!this.auth.gestion()) return;
    try {
      const [us, est] = await Promise.all([
        this.datos.obtener<Usuario[]>('/api/usuarios', 'usuarios'),
        this.datos.obtener<Record<string, EstadoServidor>>('/api/fichajes/equipo', 'equipo-hoy'),
      ]);
      this.equipo.set(us.datos.filter(u => u.activo && u.id !== this.auth.usuario()?.id).map(u => {
        const e = est.datos[u.id] ?? { estado: 'fuera', desde: null, minutos_hoy: 0 };
        const etiqueta = e.estado === 'trabajando' ? 'Trabajando' : e.estado === 'pausa' ? 'En pausa' : (e.desde ? 'Ha terminado' : 'Sin fichar');
        const texto = e.estado === 'fuera'
          ? (e.desde ? `Salida a las ${hhmm(e.desde)}, ${minutos(e.minutos_hoy)}` : 'Todavía no ha fichado')
          : `Desde las ${hhmm(e.desde)}. Lleva ${minutos(e.minutos_hoy)} hoy`;
        return { u, estado: e.estado, etiqueta, texto };
      }));
    } catch { /* sin conexión */ }
  }

  nombreVehiculo(id: string) {
    const v = this.t.vehiculos().find(x => x.id === id);
    return v ? `${v.nombre}${v.matricula ? ' (' + v.matricula + ')' : ''}` : 'Camión';
  }

  async fichar(tipo: TipoFichaje) {
    this.ocupado.set(true);
    try { await this.t.fichar(tipo); } catch (e) { alert(textoError(e)); } finally { this.ocupado.set(false); }
  }

  abrirInicio() {
    this.error.set(''); this.editarKm.set(false); this.ficharTambien = true; this.km = null;
    this.vehiculoId = this.auth.usuario()?.vehiculo_id ?? '';
    this.hoja.set('inicio');
    this.cambiarVehiculo();
  }

  async cambiarVehiculo() {
    this.editarKm.set(false); this.ultimo.set(null); this.km = null;
    if (!this.vehiculoId) return;
    const u = await this.t.ultimoKm(this.vehiculoId);
    this.ultimo.set(u);
    if (u?.km != null) this.km = u.km;
  }

  async empezar() {
    this.error.set('');
    if (!this.vehiculoId) { this.error.set('Elige el camión'); return; }
    if (this.km == null || this.km < 0) { this.error.set('Indica los kilómetros de salida'); this.editarKm.set(true); return; }
    this.ocupado.set(true);
    try { await this.t.empezarJornada(this.vehiculoId, Math.round(this.km), this.ficharTambien); this.hoja.set(null); }
    catch (e) { this.error.set(textoError(e)); }
    finally { this.ocupado.set(false); }
  }

  abrirCierre() {
    this.error.set(''); this.ficharTambien = true;
    this.kmFin = null; this.gasoil = null; this.peajes = null; this.observaciones = '';
    this.hoja.set('cierre');
  }

  async cerrar() {
    this.error.set('');
    if (this.kmFin == null) { this.error.set('Indica los kilómetros de llegada'); return; }
    this.ocupado.set(true);
    try {
      await this.t.cerrarJornada({ km_fin: Math.round(this.kmFin), gasoil: this.gasoil ?? 0, peajes: this.peajes ?? 0,
        observaciones: this.observaciones.trim() }, this.ficharTambien);
      this.hoja.set(null);
    } catch (e) { this.error.set((e as Error).message || textoError(e)); }
    finally { this.ocupado.set(false); }
  }

  cerrarHoja(ev: MouseEvent) { if (ev.target === ev.currentTarget) this.hoja.set(null); }
}
