import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AlbaranDetalleComponent } from '../comun/albaran-detalle.component';
import { AlbaranFormComponent } from '../comun/albaran-form.component';
import { DecaComponent } from '../comun/deca.component';
import { MapaComponent, PuntoMapa } from '../comun/mapa.component';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { MaestrosService } from '../core/maestros.service';
import { Albaran, CamionCartrack, EstadoServidor, Jornada, Porte, TIPOS_SERVICIO, TipoFichaje, Usuario } from '../core/modelos';
import { ServiciosService } from '../core/servicios.service';
import { SincroService } from '../core/sincro.service';
import { TrabajoService, UltimoKm } from '../core/trabajo.service';
import { diaLocal, eur, fechaCorta, fechaLarga, hhmm, minutos, rutaTxt, textoError } from '../core/util';

interface FichaEquipo {
  u: Usuario; estado: string; etiqueta: string; texto: string; jornada: Jornada | null;
  curso: Porte[]; portes: Porte[]; albaranes: Albaran[];
}

@Component({
  selector: 'app-hoy',
  imports: [FormsModule, AlbaranFormComponent, AlbaranDetalleComponent, DecaComponent, MapaComponent],
  template: `
  <p class="fecha">{{ hoy }}</p>
  <h1 class="titulo">Hola, {{ nombre() }}</h1>
  @if (t.copia()) { <p class="nota">Mostrando los últimos datos guardados en el móvil.</p> }

  @if (auth.conductor()) {
    @if (misAvisos().length) { <div class="aviso">{{ misAvisos() }}</div> }

    <section class="tarjeta">
      <div class="fila entre">
        <div><div class="nota">Registro de jornada</div><div class="ruta">{{ textoEstado() }}</div></div>
        <div class="derecha"><div class="reloj">{{ horas() }}</div><div class="nota">trabajado hoy</div></div>
      </div>
      <div class="acciones">
        @for (tipo of t.posibles(); track tipo) {
          <button class="btn" [class.primario]="tipo === 'entrada' || tipo === 'reanudar'" [class.oscuro]="tipo === 'salida'"
                  (click)="fichar(tipo)" [disabled]="ocupado()">{{ etiquetas[tipo] }}</button>
        }
      </div>
      @if (t.fichajes().length) {
        <div class="marcas">@for (f of t.fichajes(); track f.id) {
          <span class="mf" [class.pend]="f.pendiente" [class.anul]="f.anulado">{{ et(f.tipo) }} {{ hhmm(f.ts) }}</span> }</div>
      }
    </section>

    @if (t.jornada(); as j) {
      <section class="tarjeta jornada">
        <div class="fila entre">
          <div><div class="ruta">{{ m.nombreVehiculo(j.vehiculo_id) }}</div>
            <div class="nota">Salida a las {{ hhmm(j.inicio) }} con {{ j.km_inicio.toLocaleString('es-ES') }} km</div></div>
          <span class="pill" [class.ok]="!j.pendiente" [class.aviso-p]="j.pendiente">{{ j.pendiente ? 'Sin enviar' : 'En jornada' }}</span>
        </div>
        <div class="acciones">
          <button class="btn primario" (click)="nuevoAlbaran(null)">Registrar servicio</button>
          <button class="btn" (click)="abrirCierre()">Cerrar jornada</button>
        </div>
      </section>
    } @else {
      <section class="tarjeta jornada">
        <div class="ruta">Aún no has empezado la jornada con el camión</div>
        <p class="nota">Elige el camión: los kilómetros de salida se rellenan solos.</p>
        <button class="btn primario bloque" (click)="abrirInicio()">Empezar jornada</button>
      </section>
    }

    @if (misPortes().length) {
      <h3>Portes asignados hoy ({{ pendientesHoy() }} por hacer)</h3>
      <div class="lista">
        @for (p of misPortes(); track p.id) {
          <div class="item">
            <div class="crece">
              <div class="t">{{ p.hora ? p.hora + ', ' : '' }}{{ ruta(p) }}</div>
              <div class="s">{{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}, {{ m.nombreCliente(p.cliente_id) }}</div>
              @if (p.notas) { <div class="s">{{ p.notas }}</div> }
              @if (p.deca_numero) { <button class="enlace nota" (click)="decaVer.set(p)">DeCA {{ p.deca_numero }}: ver QR</button> }
              @else { <span class="pill malo">Sin DeCA</span> }
            </div>
            <div class="columna">
              @if (p.estado === 'hecho') { <span class="pill ok">Hecho</span> }
              @else {
                @if (p.estado === 'encurso') { <span class="pill aviso-p">En curso desde {{ hhmm(p.inicio) }}</span> }
                @else { <button class="btn" (click)="empezarPorte(p)">Empezar porte</button> }
                <button class="btn primario" (click)="nuevoAlbaran(p)">Hacer albarán</button>
              }
            </div>
          </div>
        }
      </div>
    }

    <h3>Mis servicios de hoy</h3>
    @if (misAlbaranes().length) {
      <div class="lista">@for (a of misAlbaranes(); track a.id) {
        <button class="item" (click)="detalle.set(a)">
          <div class="crece"><div class="t">{{ ruta(a) }}</div><div class="s">{{ tipos[a.tipo] }} de {{ a.maquina || 'maquinaria' }}, {{ m.nombreCliente(a.cliente_id) }}</div></div>
          <span class="pill" [class.aviso-p]="a.pendiente || !a.con_firma">{{ a.pendiente ? 'Sin enviar' : a.con_firma ? 'Firmado' : 'Sin firma' }}</span>
        </button> }</div>
    } @else { <p class="nota">{{ t.jornada() ? 'Cuando termines una carga o descarga, regístrala con fotos y la firma del receptor.' : 'Empieza la jornada para registrar servicios.' }}</p> }
  }

  @if (auth.gestion()) {
    @if (camiones().length) {
      <div class="fila entre" style="margin-top:24px"><h3 style="margin:0">Camiones ahora</h3><span class="pill ok">Cartrack</span></div>
      <app-mapa [puntos]="puntos()" [seleccionado]="camionSel()" (elegir)="elegirCamion($event)" />
      @if (fichaCamion(); as fc) {
        <section class="tarjeta jornada" style="margin-top:10px">
          <div class="fila entre"><div><div class="ruta">{{ m.nombreVehiculo(fc.c.vehiculo_id) }}</div>
            <div class="nota">{{ fc.j ? m.nombreUsuario(fc.j.usuario_id) + ', salió a las ' + hhmm(fc.j.inicio) : 'Sin jornada abierta hoy' }}</div></div>
            <button class="x" (click)="camionSel.set(null)" aria-label="Cerrar ficha">✕</button></div>
          <dl class="kv">
            <dt>Estado</dt><dd>{{ estadoCamion(fc.c) }}</dd>
            <dt>Cuentakilómetros</dt><dd>{{ (fc.c.odometro_km ?? 0).toLocaleString('es-ES', { maximumFractionDigits: 0 }) }} km{{ fc.j ? ', ' + kmHoy(fc) + ' km hoy' : '' }}</dd>
            <dt>Depósito</dt><dd>{{ fc.c.combustible != null ? fc.c.combustible + ' %' : '—' }}</dd>
            <dt>Dato de</dt><dd>{{ fc.c.evento_ts ? hhmm(fecha(fc.c.evento_ts)) : '—' }}</dd>
            @if (fc.curso) { <dt>En curso</dt><dd>{{ tipos[fc.curso.tipo] }} de {{ fc.curso.maquina || 'maquinaria' }}, {{ ruta(fc.curso) }}</dd> }
          </dl>
        </section>
      }
    } @else if (cartrackConfigurado() === false) {
      <p class="nota" style="margin-top:20px">Cartrack aún no está conectado: cuando lo esté, aquí saldrá el mapa con los camiones.</p>
    }

    <h3>El equipo hoy</h3>
    @for (e of equipo(); track e.u.id) {
      <section class="tarjeta" [class.jornada]="e.curso.length">
        <div class="fila entre"><div class="ruta">{{ e.u.nombre }}</div>
          <span class="pill" [class.ok]="e.estado === 'trabajando'" [class.aviso-p]="e.estado === 'pausa'">{{ e.etiqueta }}</span></div>
        <div class="nota">{{ e.texto }}</div>
        @if (e.jornada) { <div class="nota">{{ m.nombreVehiculo(e.jornada.vehiculo_id) }}: {{ e.jornada.fin ? 'jornada cerrada, ' + ((e.jornada.km_fin ?? 0) - e.jornada.km_inicio) + ' km' : 'salió a las ' + hhmm(e.jornada.inicio) + ' con ' + e.jornada.km_inicio.toLocaleString('es-ES') + ' km' }}</div> }
        @for (p of e.curso; track p.id) { <div class="aviso" style="margin-top:8px"><b>Porte en curso desde las {{ hhmm(p.inicio) }}:</b> {{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}, {{ ruta(p) }} ({{ m.nombreCliente(p.cliente_id) }})</div> }
        @if (e.portes.length) { <div class="nota" style="margin-top:6px">Portes de hoy: {{ hechos(e.portes) }} de {{ e.portes.length }} hechos</div> }
        @if (e.albaranes.length) {
          <div class="nota" style="margin-top:6px"><b>{{ e.albaranes.length }} {{ e.albaranes.length === 1 ? 'albarán' : 'albaranes' }} hoy, {{ eur(suma(e.albaranes)) }}</b></div>
          <div class="lista" style="margin-top:6px">@for (a of e.albaranes; track a.id) {
            <button class="item" (click)="detalle.set(a)"><div class="crece"><div class="t">{{ a.hora ? a.hora + ', ' : '' }}{{ ruta(a) }}</div>
              <div class="s">{{ m.nombreCliente(a.cliente_id) }}</div></div><span class="pill" [class.aviso-p]="!a.con_firma">{{ a.con_firma ? 'Firmado' : 'Sin firma' }}</span></button> }</div>
        }
      </section>
    } @empty { <p class="nota">Sin datos del equipo (hace falta conexión).</p> }
  }

  @if (hoja() === 'inicio') {
    <div class="hoja-fondo" (click)="cerrarHoja($event)">
      <form class="hoja" (ngSubmit)="empezar()">
        <div class="hoja-cab"><h2>Empezar jornada</h2><button type="button" class="x" (click)="hoja.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Camión</span>
          <select name="v" [(ngModel)]="vehiculoId" (ngModelChange)="cambiarVehiculo()" required>
            <option value="">Elige camión</option>
            @for (v of m.vehiculosActivos(); track v.id) { <option [value]="v.id">{{ v.nombre }}{{ v.matricula ? ' (' + v.matricula + ')' : '' }}</option> }
          </select></label>
        @if (ultimo()?.km != null && !editarKm()) {
          <div class="aviso info">
            Sales con {{ ultimo()!.km!.toLocaleString('es-ES') }} km, {{ ultimo()!.fuente === 'cartrack' ? 'leídos del cuentakilómetros (Cartrack)' : 'los del último cierre (' + fechaCorta(ultimo()!.fecha) + (ultimo()!.conductor ? ', ' + ultimo()!.conductor : '') + ')' }}.
            <button type="button" class="enlace" (click)="editarKm.set(true)">No coincide</button>
          </div>
        } @else if (vehiculoId) {
          <label class="campo"><span>Kilómetros al salir</span><input name="km" type="number" inputmode="numeric" min="0" [(ngModel)]="km" required></label>
        }
        @if (t.estado().estado === 'fuera') { <label class="check"><input type="checkbox" name="fe" [(ngModel)]="ficharTambien"> Fichar también la entrada</label> }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primario bloque" [disabled]="ocupado()">Empezar jornada</button>
      </form>
    </div>
  }

  @if (hoja() === 'cierre') {
    <div class="hoja-fondo" (click)="cerrarHoja($event)">
      <form class="hoja" (ngSubmit)="cerrar()">
        <div class="hoja-cab"><h2>Cerrar jornada</h2><button type="button" class="x" (click)="hoja.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Kilómetros al llegar</span>
          <input name="kf" type="number" inputmode="numeric" [min]="t.jornada()?.km_inicio ?? 0" [(ngModel)]="kmFin" required>
          <small>Salida: {{ t.jornada()?.km_inicio?.toLocaleString('es-ES') }} km{{ kmCartrack() ? '. Rellenado con Cartrack.' : '' }}</small></label>
        <div class="dos">
          <label class="campo"><span>Gasoil (€)</span><input name="g" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="gasoil"></label>
          <label class="campo"><span>Peajes (€)</span><input name="p" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="peajes"></label>
        </div>
        <label class="campo"><span>Incidencias</span><textarea name="o" [(ngModel)]="observaciones" placeholder="Averías, esperas, lo que la oficina deba saber"></textarea></label>
        @if (t.estado().estado !== 'fuera') { <label class="check"><input type="checkbox" name="fs" [(ngModel)]="ficharTambien"> Fichar también la salida</label> }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn oscuro bloque" [disabled]="ocupado()">Cerrar jornada</button>
      </form>
    </div>
  }

  @if (formAlbaran()) { <app-albaran-form [porte]="porteAlbaran()" [jornada]="t.jornada()" (cerrar)="albaranCerrado($event)" /> }
  @if (detalle(); as a) { <app-albaran-detalle [a]="a" (cerrar)="detalle.set(null); $event && cargar()" /> }
  @if (decaVer(); as p) { <app-deca [porte]="p" (cerrar)="decaVer.set(null)" /> }
  `,
})
export class HoyComponent implements OnDestroy {
  auth = inject(AuthService);
  t = inject(TrabajoService);
  m = inject(MaestrosService);
  private datos = inject(DatosService);
  private sincro = inject(SincroService);
  private srv = inject(ServiciosService);
  private sub: Subscription;

  hoy = fechaLarga(diaLocal());
  hhmm = hhmm; fechaCorta = fechaCorta; eur = eur; ruta = rutaTxt; tipos = TIPOS_SERVICIO;
  etiquetas: Record<TipoFichaje, string> = { entrada: 'Fichar entrada', pausa: 'Pausa', reanudar: 'Volver de la pausa', salida: 'Fichar salida' };
  cortas: Record<string, string> = { entrada: 'Entrada', pausa: 'Pausa', reanudar: 'Vuelta', salida: 'Salida' };
  et = (t: string) => this.cortas[t] ?? t;
  fecha = (s: number) => new Date(s * 1000).toISOString();
  suma = (l: Albaran[]) => l.reduce((a, x) => a + +x.importe, 0);
  hechos = (l: Porte[]) => l.filter(p => p.estado === 'hecho').length;

  nombre = computed(() => (this.auth.usuario()?.nombre ?? '').split(' ')[0]);
  horas = computed(() => minutos(this.t.minutosHoy()).replace(' min', ''));
  textoEstado = computed(() => {
    const e = this.t.estado();
    if (e.estado === 'trabajando') return `Trabajando desde las ${hhmm(e.desde)}`;
    if (e.estado === 'pausa') return `En pausa desde las ${hhmm(e.desde)}`;
    return e.desde ? `Salida fichada a las ${hhmm(e.desde)}` : 'Sin fichar hoy';
  });
  misAvisos = computed(() => {
    const u = this.auth.usuario(); if (!u) return '';
    const l: string[] = [];
    for (const [k, n] of [['carnet', 'Carnet'], ['cap', 'CAP'], ['tarjeta_tacografo', 'Tarjeta de tacógrafo']] as const) {
      const v = u[k]; if (!v) continue;
      const d = Math.round((new Date(v).getTime() - new Date(diaLocal()).getTime()) / 86400000);
      if (d < 0) l.push(`${n}: caducó hace ${-d} días`); else if (d <= 30) l.push(`${n}: caduca en ${d} días`);
    }
    return l.join('. ');
  });

  portesHoy = signal<Porte[]>([]);
  albaranesHoy = signal<Albaran[]>([]);
  misPortes = computed(() => this.portesHoy().filter(p => p.conductor_id === this.auth.usuario()?.id).sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99')));
  pendientesHoy = computed(() => this.misPortes().filter(p => p.estado !== 'hecho').length);
  misAlbaranes = computed(() => this.albaranesHoy().filter(a => a.conductor_id === this.auth.usuario()?.id));

  hoja = signal<'inicio' | 'cierre' | null>(null);
  ocupado = signal(false); error = signal('');
  ultimo = signal<UltimoKm | null>(null);
  editarKm = signal(false); kmCartrack = signal(false);
  vehiculoId = ''; km: number | null = null; ficharTambien = true;
  kmFin: number | null = null; gasoil: number | null = null; peajes: number | null = null; observaciones = '';

  formAlbaran = signal(false); porteAlbaran = signal<Porte | null>(null);
  detalle = signal<Albaran | null>(null); decaVer = signal<Porte | null>(null);

  equipo = signal<FichaEquipo[]>([]);
  camiones = signal<CamionCartrack[]>([]);
  cartrackConfigurado = signal<boolean | null>(null);
  jornadasHoy = signal<Jornada[]>([]);
  camionSel = signal<string | null>(null);
  puntos = computed<PuntoMapa[]>(() => this.camiones().filter(c => c.lat != null && c.lon != null).map(c => {
    const mov = c.contacto && (c.velocidad ?? 0) > 3, v = this.m.vehiculo(c.vehiculo_id);
    const j = this.jornadasHoy().find(x => x.vehiculo_id === c.vehiculo_id && !x.fin);
    return { id: c.vehiculo_id, lat: c.lat!, lon: c.lon!, etiqueta: (v?.nombre.match(/\d+/)?.[0] ?? v?.nombre?.[0] ?? '?'),
      color: mov ? '#2A7548' : c.contacto ? '#9A5B00' : '#566570',
      titulo: `${v?.nombre ?? c.matricula}${j ? ', ' + this.m.nombreUsuario(j.usuario_id) : ''}` };
  }));
  fichaCamion = computed(() => {
    const c = this.camiones().find(x => x.vehiculo_id === this.camionSel()); if (!c) return null;
    const j = this.jornadasHoy().find(x => x.vehiculo_id === c.vehiculo_id && !x.fin) ?? null;
    const curso = j ? this.portesHoy().find(p => p.conductor_id === j.usuario_id && p.estado === 'encurso') ?? null : null;
    return { c, j, curso };
  });

  constructor() {
    this.cargar();
    this.sub = this.sincro.enviado.subscribe(() => this.cargar());
  }
  ngOnDestroy() { this.sub.unsubscribe(); }

  async cargar() {
    await Promise.all([this.m.cargar(), this.t.cargar()]);
    const hoy = diaLocal();
    const q = this.auth.gestion() ? `desde=${hoy}&hasta=${hoy}` : `desde=${hoy}&hasta=${hoy}`;
    const [p, a] = await Promise.all([this.srv.portes(hoy, hoy), this.srv.albaranes(q, `albaranes:${hoy}`)]);
    this.portesHoy.set(p.portes);
    this.albaranesHoy.set(a.albaranes.filter(x => x.fecha === hoy));
    if (this.auth.gestion()) this.cargarEquipo();
  }

  async cargarEquipo() {
    const hoy = diaLocal();
    try {
      const [est, jor, ct] = await Promise.all([
        this.datos.obtener<Record<string, EstadoServidor>>('/api/fichajes/equipo', 'equipo-hoy'),
        this.datos.obtener<Jornada[]>(`/api/jornadas?desde=${hoy}&hasta=${hoy}`, `jornadas:${hoy}`),
        this.datos.obtener<{ configurado: boolean; vehiculos: CamionCartrack[] }>('/api/cartrack/vehiculos', 'cartrack').catch(() => null),
      ]);
      this.jornadasHoy.set(jor.datos);
      this.camiones.set(ct?.datos.vehiculos ?? []); this.cartrackConfigurado.set(ct?.datos.configurado ?? null);
      const yo = this.auth.usuario()?.id;
      this.equipo.set(this.m.usuarios().filter(u => u.activo && u.id !== yo).map(u => {
        const e = est.datos[u.id] ?? { estado: 'fuera', desde: null, minutos_hoy: 0 };
        const etiqueta = e.estado === 'trabajando' ? 'Trabajando' : e.estado === 'pausa' ? 'En pausa' : (e.desde ? 'Ha terminado' : 'Sin fichar');
        const texto = e.estado === 'fuera'
          ? (e.desde ? `Salida a las ${hhmm(e.desde)}, ${minutos(e.minutos_hoy)}` : 'Todavía no ha fichado')
          : `Desde las ${hhmm(e.desde)}. Lleva ${minutos(e.minutos_hoy)} hoy`;
        const portes = this.portesHoy().filter(p => p.conductor_id === u.id);
        const js = jor.datos.filter(j => j.usuario_id === u.id);
        return { u, estado: e.estado, etiqueta, texto, jornada: js.find(j => !j.fin) ?? js[0] ?? null, portes,
          curso: portes.filter(p => p.estado === 'encurso'), albaranes: this.albaranesHoy().filter(a => a.conductor_id === u.id) };
      }).sort((a, b) => b.curso.length - a.curso.length || a.u.nombre.localeCompare(b.u.nombre)));
    } catch { /* sin conexión */ }
  }

  estadoCamion(c: CamionCartrack) {
    const v = Math.round(c.velocidad ?? 0);
    return c.contacto && v > 3 ? `En marcha a ${v} km/h` : c.contacto ? 'Parado con el motor en marcha' : 'Apagado';
  }
  kmHoy(fc: { c: CamionCartrack; j: Jornada | null }) { return fc.j ? Math.max(0, Math.round((fc.c.odometro_km ?? 0) - fc.j.km_inicio)) : 0; }
  elegirCamion(id: string) { this.camionSel.set(this.camionSel() === id ? null : id); }

  async fichar(tipo: TipoFichaje) {
    this.ocupado.set(true);
    try { await this.t.fichar(tipo); } catch (e) { alert(textoError(e)); } finally { this.ocupado.set(false); }
  }

  async empezarPorte(p: Porte) {
    if (!this.t.jornada()) { alert('Empieza la jornada antes de salir al porte'); return; }
    if (!p.deca_numero) { alert('Falta el DeCA de este porte: pídeselo al encargado antes de salir'); return; }
    await this.srv.empezar(p);
    this.portesHoy.update(l => l.map(x => x.id === p.id ? { ...x, estado: 'encurso', inicio: new Date().toISOString() } : x));
  }

  nuevoAlbaran(p: Porte | null) {
    if (!this.t.jornada() && !this.auth.gestion()) { alert('Empieza la jornada antes de registrar servicios'); return; }
    this.porteAlbaran.set(p); this.formAlbaran.set(true);
  }
  albaranCerrado(ok: boolean) { this.formAlbaran.set(false); if (ok) this.cargar(); }

  abrirInicio() {
    this.error.set(''); this.editarKm.set(false); this.ficharTambien = true; this.km = null;
    this.vehiculoId = this.auth.usuario()?.vehiculo_id ?? '';
    this.hoja.set('inicio'); this.cambiarVehiculo();
  }
  async cambiarVehiculo() {
    this.editarKm.set(false); this.ultimo.set(null); this.km = null;
    if (!this.vehiculoId) return;
    const u = await this.t.ultimoKm(this.vehiculoId);
    this.ultimo.set(u); if (u?.km != null) this.km = u.km;
  }
  async empezar() {
    this.error.set('');
    if (!this.vehiculoId) { this.error.set('Elige el camión'); return; }
    if (this.km == null || this.km < 0) { this.error.set('Indica los kilómetros de salida'); this.editarKm.set(true); return; }
    this.ocupado.set(true);
    try { await this.t.empezarJornada(this.vehiculoId, Math.round(this.km), this.ficharTambien); this.hoja.set(null); }
    catch (e) { this.error.set(textoError(e)); } finally { this.ocupado.set(false); }
  }
  async abrirCierre() {
    this.error.set(''); this.ficharTambien = true; this.kmFin = null; this.gasoil = null; this.peajes = null; this.observaciones = '';
    this.kmCartrack.set(false); this.hoja.set('cierre');
    const j = this.t.jornada();
    if (j) { const u = await this.t.ultimoKm(j.vehiculo_id); if ((u as any)?.fuente === 'cartrack' && u!.km! >= j.km_inicio) { this.kmFin = u!.km; this.kmCartrack.set(true); } }
  }
  async cerrar() {
    this.error.set('');
    if (this.kmFin == null) { this.error.set('Indica los kilómetros de llegada'); return; }
    this.ocupado.set(true);
    try {
      await this.t.cerrarJornada({ km_fin: Math.round(this.kmFin), gasoil: this.gasoil ?? 0, peajes: this.peajes ?? 0, observaciones: this.observaciones.trim() }, this.ficharTambien);
      this.hoja.set(null);
    } catch (e) { this.error.set((e as Error).message || textoError(e)); } finally { this.ocupado.set(false); }
  }
  cerrarHoja(ev: MouseEvent) { if (ev.target === ev.currentTarget) this.hoja.set(null); }
}
