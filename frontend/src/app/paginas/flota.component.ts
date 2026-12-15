import { DesplegableComponent } from '../comun/desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ServiciosService } from '../core/servicios.service';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { Vehiculo } from '../core/modelos';
import { diaLocal, diasHasta, fechaCorta, fechaLarga, sumarDias, textoError } from '../core/util';
import { Recorrido, RecorridoComponent } from '../comun/recorrido.component';

export const REMOLQUE = 'Góndola o semirremolque';
const TIPOS = ['Cabeza tractora', 'Góndola o semirremolque', 'Camión grúa', 'Camión portamaquinaria', 'Furgoneta', 'Otro'];

@Component({
  selector: 'app-camiones',
  imports: [FormsModule, DesplegableComponent, RecorridoComponent],
  template: `
  <div class="fila entre"><h1 class="titulo">Camiones</h1>
    @if (auth.gestion()) { <div class="fila"><button class="btn" (click)="importar()" [disabled]="importando()">{{ importando() ? 'Leyendo Cartrack…' : 'Traer de Cartrack' }}</button>
      <button class="btn primario" (click)="abrir()">Añadir</button></div> }</div>

  @if (auth.gestion()) {
    <div class="pestanas" role="tablist">
      <button role="tab" [class.activa]="vista() === 'rutas'" (click)="irA('rutas')">Recorridos</button>
      <button role="tab" [class.activa]="vista() === 'fichas'" (click)="irA('fichas')">Fichas y documentación</button>
    </div>
  }

  @if (vista() === 'rutas' && auth.gestion()) {
    <section class="panel">
      <div class="fila envuelve rec-filtros">
        <div class="chips">
          @for (v of conMatricula(); track v.id) {
            <button class="chip" [class.activo]="camion() === v.id" (click)="elegir(v.id)">{{ v.nombre }}</button>
          }
        </div>
        <span class="crece"></span>
        <button class="chip" (click)="cambiarDia(-1)" aria-label="Día anterior">‹</button>
        <input type="date" class="chip" [ngModel]="fecha()" (ngModelChange)="ponerFecha($event)" [max]="hoy" aria-label="Día">
        <button class="chip" (click)="cambiarDia(1)" [disabled]="fecha() >= hoy" aria-label="Día siguiente">›</button>
        @if (fecha() !== hoy) { <button class="chip" (click)="ponerFecha(hoy)">Hoy</button> }
      </div>
      <h2 class="rec-tit">{{ nombreCamion() }} · {{ fechaLarga(fecha()) }}</h2>
      @if (cargandoRuta()) { <div class="mapa-vacio"><p>Pidiendo el recorrido a Cartrack…</p></div> }
      @else if (errorRuta()) { <div class="mapa-vacio"><p>{{ errorRuta() }}</p></div> }
      @else { <app-recorrido [datos]="ruta()" /> }
      @if (ruta()?.albaranes?.length) {
        <h3>Albaranes de ese día con este camión</h3>
        <div class="lista">@for (a of ruta()!.albaranes!; track a.id) {
          <div class="item"><div class="crece"><div class="t">Albarán {{ a.numero }}{{ a.hora ? ', ' + a.hora : '' }} · {{ a.cliente }}</div>
            <div class="s">{{ a.origen }} a {{ a.destino }}, {{ a.km }} km apuntados{{ a.conductor ? ', ' + a.conductor : '' }}</div></div></div>
        }</div>
      }
    </section>
  }

  @if (vista() === 'fichas' || !auth.gestion()) {
  <div class="rejilla">
  @for (v of vehiculos(); track v.id) {
    <section class="tarjeta" [class.apagado]="!v.activo">
      <div class="fila entre">
        <div><div class="ruta">{{ v.nombre }}</div><div class="nota">{{ detalle(v) }}</div>
          @if (v.marca || v.modelo) { <div class="nota">{{ [v.marca, v.modelo].join(' ').trim() }}{{ v.anio ? ' (' + v.anio + ')' : '' }}{{ v.color ? ', ' + v.color.toLowerCase() : '' }}</div> }</div>
        @if (auth.gestion()) { <div class="columna"><button class="enlace" (click)="abrir(v)">Editar</button>
          @if (v.matricula && v.tipo !== REMOLQUE) { <button class="enlace" (click)="elegir(v.id); irA('rutas')">Ver recorrido</button> }</div> }
      </div>
      <dl class="kv">
        @if (v.bastidor) { <dt>Bastidor</dt><dd class="num">{{ v.bastidor }}</dd> }
        @if (v.cartrack_id) { <dt>Cartrack</dt><dd><span class="pill ok">Con localizador</span></dd> }
        @for (d of docs; track d[0]) {
          <dt>{{ d[1] }}</dt><dd><span class="pill" [class]="clase(v[d[0]])">{{ texto(v[d[0]]) }}</span></dd>
        }
      </dl>
    </section>
  } @empty { <p class="nota">Sin vehículos dados de alta. Si los camiones llevan Cartrack, pulsa «Traer de Cartrack» para darlos de alta de una vez.</p> }
  </div>
  }

  @if (form(); as f) {
    <div class="hoja-fondo">
      <form class="hoja" (ngSubmit)="guardar()">
        <div class="hoja-cab"><h2>{{ f.id ? 'Editar vehículo' : 'Nuevo vehículo' }}</h2><button type="button" class="x" (click)="form.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Nombre</span><input name="n" [(ngModel)]="f.nombre" required placeholder="Normalmente, la matrícula"></label>
        <div class="dos">
          <label class="campo"><span>Matrícula</span><input name="m" [(ngModel)]="f.matricula"></label>
          <label class="campo"><span>Tipo</span><app-desplegable name="t" [(ngModel)]="f.tipo" [opciones]="opcTipos" etiqueta="Tipo" /></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Marca</span><input name="ma" [(ngModel)]="f.marca"></label>
          <label class="campo"><span>Modelo</span><input name="mo" [(ngModel)]="f.modelo"></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Año</span><input name="an" type="number" min="1950" max="2100" [(ngModel)]="f.anio"></label>
          <label class="campo"><span>Color</span><input name="co" [(ngModel)]="f.color"></label>
        </div>
        @if (f.tipo === REMOLQUE) {
          <label class="campo"><span>Va enganchado a</span><app-desplegable name="rd" [(ngModel)]="f.remolque_de_id" [opciones]="opcTractoras()" vacio="Ninguna" etiqueta="Cabeza tractora" /></label>
        }
        <label class="campo"><span>Número de bastidor</span><input name="ba" [(ngModel)]="f.bastidor"></label>
        <label class="campo"><span>Próxima ITV</span><input name="i" type="date" [(ngModel)]="f.itv"></label>
        <div class="dos">
          <label class="campo"><span>Vence el seguro</span><input name="s" type="date" [(ngModel)]="f.seguro"></label>
          <label class="campo"><span>Revisión tacógrafo</span><input name="ta" type="date" [(ngModel)]="f.tacografo"></label>
        </div>
        <label class="campo"><span>Vence la tarjeta de transporte</span><input name="tt" type="date" [(ngModel)]="f.tarjeta_transporte"></label>
        <label class="campo"><span>Notas</span><textarea name="no" [(ngModel)]="f.notas"></textarea></label>
        <label class="check"><input type="checkbox" name="a" [(ngModel)]="f.activo"> En servicio</label>
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primario bloque">Guardar</button>
      </form>
    </div>
  }`,
})
export class FlotaComponent {
  private srv = inject(ServiciosService);
  private ruta_ = inject(ActivatedRoute); private router = inject(Router);
  hoy = diaLocal(); fechaLarga = fechaLarga;
  vista = signal<'rutas' | 'fichas'>('rutas');
  camion = signal<string | null>(null);
  fecha = signal(diaLocal());
  ruta = signal<Recorrido | null>(null);
  cargandoRuta = signal(false); errorRuta = signal('');
  conMatricula = computed(() => this.vehiculos().filter(v => v.activo && v.matricula && v.tipo !== REMOLQUE));
  REMOLQUE = REMOLQUE;
  opcTractoras = computed(() => { const id = this.form()?.id; return this.vehiculos().filter(v => v.activo && v.id !== id && v.tipo !== REMOLQUE).map(v => ({ valor: v.id, texto: v.nombre + (v.marca ? ' · ' + v.marca : '') })); });
  nombreCamion = computed(() => this.vehiculos().find(v => v.id === this.camion())?.nombre ?? '');

  irA(v: 'rutas' | 'fichas') {
    this.vista.set(v);
    this.router.navigate([], { queryParams: { vista: v, camion: this.camion(), fecha: this.fecha() }, replaceUrl: true });
    if (v === 'rutas') this.cargarRuta();
  }
  elegir(id: string) { this.camion.set(id); if (this.vista() === 'rutas') this.irA('rutas'); }
  ponerFecha(f: string) { if (!f) return; this.fecha.set(f > this.hoy ? this.hoy : f); this.irA('rutas'); }
  cambiarDia(n: number) { this.ponerFecha(sumarDias(this.fecha(), n)); }

  private pedido = 0;
  async cargarRuta() {
    const id = this.camion(); if (!id) return;
    const n = ++this.pedido;
    this.cargandoRuta.set(true); this.errorRuta.set(''); this.ruta.set(null);
    try {
      const r = await firstValueFrom(this.http.get<Recorrido>(`/api/cartrack/ruta?vehiculo_id=${id}&fecha=${this.fecha()}`));
      if (n === this.pedido) this.ruta.set(r);
    } catch (e) { if (n === this.pedido) this.errorRuta.set(textoError(e)); }
    finally { if (n === this.pedido) this.cargandoRuta.set(false); }
  }
  detalle(v: Vehiculo) {
    const de = v.tipo === REMOLQUE && v.remolque_de_id ? 'remolque de ' + (this.vehiculos().find(x => x.id === v.remolque_de_id)?.nombre ?? '') : '';
    const lleva = this.vehiculos().filter(x => x.remolque_de_id === v.id).map(x => x.nombre).join(', ');
    return [v.matricula, v.tipo, de, lleva ? 'con ' + lleva : '', v.activo ? '' : 'de baja'].filter(Boolean).join(', ');
  }
  importando = signal(false);
  async importar() {
    this.importando.set(true);
    try {
      const r = await this.srv.importarCartrack();
      alert((r.creados.length ? `Añadidos: ${r.creados.map(c => c.matricula).join(', ')}. Pulsa «Editar» para poner el tipo o las fechas de ITV y seguro.` : 'Todos los camiones de Cartrack ya estaban en la flota.') + (r.actualizados?.length ? ` Completados con los datos de Cartrack: ${r.actualizados.map(c => c.nombre).join(', ')}.` : ''));
      this.cargar();
    } catch (e) { alert(textoError(e)); } finally { this.importando.set(false); }
  }

  auth = inject(AuthService);
  private http = inject(HttpClient);
  private datos = inject(DatosService);
  tipos = TIPOS; opcTipos = TIPOS.map(t => ({ valor: t, texto: t }));
  docs = [['itv', 'ITV'], ['seguro', 'Seguro'], ['tacografo', 'Tacógrafo'], ['tarjeta_transporte', 'Tarjeta transporte']] as const;
  vehiculos = signal<Vehiculo[]>([]);
  form = signal<(Partial<Vehiculo> & { activo: boolean }) | null>(null);
  error = signal('');

  constructor() {
    const q = this.ruta_.snapshot.queryParamMap;
    if (q.get('vista') === 'fichas' || !this.auth.gestion()) this.vista.set('fichas');
    if (q.get('fecha')) this.fecha.set(q.get('fecha')!);
    this.camion.set(q.get('camion'));
    this.cargar().then(() => {
      if (!this.camion()) this.camion.set(this.conMatricula()[0]?.id ?? null);
      if (this.vista() === 'rutas') this.cargarRuta();
    });
  }

  async cargar() {
    try { this.vehiculos.set((await this.datos.obtener<Vehiculo[]>('/api/vehiculos', 'vehiculos')).datos); } catch { }
  }

  clase(f: string | null) { const d = diasHasta(f); return d == null ? '' : d < 0 ? 'malo' : d <= 30 ? 'aviso-p' : 'ok'; }
  texto(f: string | null) { const d = diasHasta(f); return d == null ? 'Sin fecha' : d < 0 ? 'Caducado' : d <= 30 ? `${d} días` : fechaCorta(f); }

  abrir(v?: Vehiculo) {
    this.error.set('');
    this.form.set(v ? { ...v } : { nombre: '', matricula: '', tipo: 'Camión portamaquinaria', itv: null, seguro: null, tacografo: null, tarjeta_transporte: null, notas: '', activo: true });
  }

  async guardar() {
    const f = this.form()!; this.error.set('');
    const body = { nombre: f.nombre, matricula: f.matricula || null, tipo: f.tipo || null, itv: f.itv || null, seguro: f.seguro || null,
      tacografo: f.tacografo || null, tarjeta_transporte: f.tarjeta_transporte || null, notas: f.notas || null, activo: f.activo,
      marca: f.marca || null, remolque_de_id: f.tipo === REMOLQUE ? (f.remolque_de_id || null) : null, modelo: f.modelo || null, anio: f.anio || null, color: f.color || null, bastidor: f.bastidor || null };
    try {
      if (f.id) await firstValueFrom(this.http.put(`/api/vehiculos/${f.id}`, body));
      else await firstValueFrom(this.http.post('/api/vehiculos', body));
      this.form.set(null); this.cargar();
    } catch (e) { this.error.set(textoError(e)); }
  }
}
