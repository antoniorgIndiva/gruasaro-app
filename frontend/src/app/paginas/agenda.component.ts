import { DesplegableComponent } from '../comun/desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ClienteSelectComponent } from '../comun/cliente-select.component';
import { DecaComponent } from '../comun/deca.component';
import { MaestrosService } from '../core/maestros.service';
import { Porte, TIPOS_SERVICIO, TipoServicio } from '../core/modelos';
import { ServiciosService } from '../core/servicios.service';
import { diaLocal, fechaLarga, hhmm, rutaTxt, sumarDias, textoError, conceptoAuto } from '../core/util';

interface FormPorte {
  id?: string; fecha: string; hora: string; conductor_id: string; vehiculo_id: string; cliente_id: string; tipo: TipoServicio;
  maquina: string; ctr: string; maq: string; chasis: string; origen: string; destino: string; importe: number | null; concepto: string; notas: string; emitir_deca: boolean;
}

@Component({
  selector: 'app-agenda',
  imports: [FormsModule, DesplegableComponent, ClienteSelectComponent, DecaComponent],
  template: `
  <div class="fila entre"><h1 class="titulo">Agenda</h1><button class="btn primario" (click)="abrir()">Nuevo porte</button></div>
  <div class="solo-escritorio">
    <div class="fila envuelve">
      <button class="chip" (click)="irA(sumar(dia(), -7))" aria-label="Semana anterior">‹ Semana anterior</button>
      <input type="date" class="chip" [ngModel]="dia()" (ngModelChange)="irA($event)" aria-label="Día">
      <button class="chip" (click)="irA(sumar(dia(), 7))" aria-label="Semana siguiente">Semana siguiente ›</button>
      @if (!enSemana(hoy)) { <button class="chip" (click)="irA(hoy)">Esta semana</button> }
      @if (sinDecaSemana()) { <span class="crece"></span><span class="pill malo">{{ sinDecaSemana() }} sin DeCA esta semana</span> }
    </div>
    <div class="semana-tab">
      @for (d of tablero(); track d.dia) {
        <div class="sem-col" [class.hoy-col]="d.dia === hoy" [class.sel]="d.dia === dia()">
          <div class="sem-cab"><button class="enlace-sin" (click)="irA(d.dia)">{{ d.txt }}</button>
            <button class="sem-mas" (click)="irA(d.dia); abrir()" title="Nuevo porte este día" [attr.aria-label]="'Nuevo porte el ' + d.txt">+</button></div>
          @for (p of d.portes; track p.id) {
            <button class="sem-porte" [class.hecho]="p.estado === 'hecho'" [class.curso]="p.estado === 'encurso'" (click)="abrir(p)">
              <div class="fila entre" style="margin:0"><b>{{ p.hora || 'Sin hora' }}</b>
                @if (!p.deca_numero && p.estado !== 'hecho') { <span class="pill malo">Sin DeCA</span> } @else { <span class="pill" [class.ok]="p.estado === 'hecho'" [class.aviso-p]="p.estado === 'encurso'">{{ estados[p.estado] }}</span> }</div>
              <div class="sp-con">{{ m.nombreUsuario(p.conductor_id) }}</div>
              <div class="sp-ruta">{{ ruta(p) }}</div>
              <div class="sp-s">{{ m.nombreCliente(p.cliente_id) }}, {{ p.maquina || tipos[p.tipo] }}</div>
            </button>
          } @empty { <p class="sem-vacio">Sin portes</p> }
        </div>
      }
    </div>
    @if (sinDeca().length) {
      <div class="aviso fila entre envuelve" style="margin-top:14px"><span>{{ fechaLarga(dia()) }}: {{ sinDeca().length }} porte{{ sinDeca().length === 1 ? '' : 's' }} sin DeCA.</span>
        <button class="btn" (click)="emitirPendientes()">Emitir los DeCA de ese día</button></div>
    }
  </div>

  <div class="solo-movil">
  <div class="fila envuelve">
    <button class="chip" (click)="mover(-1)" aria-label="Día anterior">‹</button>
    <input type="date" class="chip" [ngModel]="dia()" (ngModelChange)="irA($event)" aria-label="Día">
    <button class="chip" (click)="mover(1)" aria-label="Día siguiente">›</button>
    @if (dia() !== hoy) { <button class="chip" (click)="irA(hoy)">Hoy</button> }
  </div>
  <div class="chips">@for (d of semana(); track d.dia) {
    <button class="chip" [attr.aria-pressed]="d.dia === dia()" (click)="irA(d.dia)">{{ d.txt }}{{ d.n ? ' (' + d.n + ')' : '' }}</button> }</div>
  <p class="fecha">{{ fechaLarga(dia()) }}</p>

  @if (sinDeca().length) {
    <div class="aviso fila entre envuelve" style="margin-bottom:12px"><span>{{ sinDeca().length }} porte{{ sinDeca().length === 1 ? '' : 's' }} sin DeCA. Es obligatorio antes de salir.</span>
      <button class="btn" (click)="emitirPendientes()">Emitir los DeCA pendientes</button></div>
  }
  @for (g of grupos(); track g.id) {
    <h3>{{ g.nombre }}</h3>
    <div class="lista">@for (p of g.portes; track p.id) {
      <button class="item" (click)="abrir(p)">
        <div class="crece"><div class="t">{{ p.hora ? p.hora + ', ' : '' }}{{ ruta(p) }}</div>
          <div class="s">{{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}, {{ m.nombreCliente(p.cliente_id) }}{{ p.vehiculo_id ? ', ' + m.nombreVehiculo(p.vehiculo_id) : '' }}</div></div>
        <div class="columna"><span class="pill" [class.ok]="p.estado === 'hecho'" [class.aviso-p]="p.estado === 'encurso'">{{ estados[p.estado] }}</span>
          <span class="pill" [class.malo]="!p.deca_numero">{{ p.deca_numero ? 'DeCA' : 'Sin DeCA' }}</span></div>
      </button> }</div>
  } @empty {
    <div class="vacio"><h2>Sin portes este día</h2><p class="nota">Asigna los trabajos y cada conductor los verá en su pantalla Hoy con el albarán medio rellenado.</p>
      @if (proximo()) { <button class="btn primario" (click)="irA(proximo()!)">Ir al próximo día con portes</button> }</div>
  }
  @if (libres().length && grupos().length) { <p class="nota">Sin portes: {{ libres().join(', ') }}.</p> }
  </div>

  @if (form(); as f) {
    <div class="hoja-fondo">
      <form class="hoja" (ngSubmit)="guardar()">
        <div class="hoja-cab"><h2>{{ f.id ? 'Porte' : 'Nuevo porte' }}</h2><button type="button" class="x" (click)="form.set(null)" aria-label="Cerrar">✕</button></div>
        @if (actual()?.estado === 'hecho') { <div class="aviso info">Este porte ya tiene albarán: no se puede cambiar.</div> }
        @if (actual()?.deca_numero) { <div class="aviso info">DeCA {{ actual()!.deca_numero }}{{ actual()!.deca_simulado ? ' (simulado)' : '' }}. <button type="button" class="enlace" (click)="decaVer.set(actual())">Ver QR</button></div> }
        <div class="dos">
          <label class="campo"><span>Día</span><input name="f" type="date" [(ngModel)]="f.fecha" required></label>
          <label class="campo"><span>Hora</span><input name="h" type="time" [(ngModel)]="f.hora"></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Conductor</span><app-desplegable name="c" [(ngModel)]="f.conductor_id" (ngModelChange)="camionHabitual()" [requerido]="true"
            [opciones]="m.opcConductores()" vacio="Elige conductor" etiqueta="Conductor" /></label>
          <label class="campo"><span>Camión</span><app-desplegable name="v" [(ngModel)]="f.vehiculo_id" [opciones]="m.opcVehiculos()" vacio="Sin indicar" etiqueta="Camión" /></label>
        </div>
        <label class="campo"><span>Cliente</span><app-cliente-select [(valor)]="f.cliente_id" /></label>
        <div class="campo"><span>Tipo</span><div class="seg" role="group">@for (t of tiposL; track t[0]) {
          <button type="button" [attr.aria-pressed]="f.tipo === t[0]" (click)="f.tipo = t[0]">{{ t[1] }}</button> }</div></div>
        <label class="campo"><span>Máquina</span><input name="mq" [(ngModel)]="f.maquina" placeholder="Ej. Manipulador JCB 536-70"></label>
        <div class="dos">
          <label class="campo"><span>C.T.R.</span><input name="ctr" [(ngModel)]="f.ctr" placeholder="Matrícula del tractor"></label>
          <label class="campo"><span>MAQ.</span><input name="maq" [(ngModel)]="f.maq" placeholder="Matrícula de la máquina"></label>
        </div>
        <label class="campo"><span>Nº chasis</span><input name="chasis" [(ngModel)]="f.chasis" maxlength="40" placeholder="Número de chasis o de serie de la máquina"></label>
        <div class="dos">
          <label class="campo"><span>Origen</span><input name="o" [(ngModel)]="f.origen" placeholder="Dónde se carga"></label>
          <label class="campo"><span>Destino</span><input name="d" [(ngModel)]="f.destino" placeholder="Dónde se descarga"></label>
        </div>
        <label class="campo"><span>Importe (€)</span><input name="i" type="number" step="0.01" min="0" [(ngModel)]="f.importe" placeholder="Precio del porte, sin IVA">
          <small>Si aún no lo sabes, déjalo vacío: lo pone el conductor al hacer el porte.</small></label>
        <label class="campo"><span>Concepto para el albarán</span>
          <textarea name="cpt" rows="2" [ngModel]="f.concepto || conceptoAuto(f, f.fecha)"
            (ngModelChange)="f.concepto = $event.trim() === conceptoAuto(f, f.fecha) ? '' : $event"></textarea>
          @if (f.concepto) { <small>Escrito a mano. <button type="button" class="enlace" (click)="f.concepto = ''">Volver a rellenarlo solo</button></small> }
          @else { <small>Se rellena solo con el tipo, la máquina, el origen y el destino. Puedes cambiarlo.</small> }</label>
        <label class="campo"><span>Notas para el conductor</span><textarea name="n" [(ngModel)]="f.notas" placeholder="Contacto en destino, accesos, horario de la finca…"></textarea></label>
        @if (!actual()?.deca_numero) { <label class="check"><input type="checkbox" name="dc" [(ngModel)]="f.emitir_deca"> Emitir el DeCA al guardar</label> }
        @if (error()) { <p class="error">{{ error() }}</p> }
        @if (actual()?.estado !== 'hecho') { <button class="btn primario bloque">Guardar porte</button> }
        @if (f.id && actual()?.estado === 'pendiente') { <button type="button" class="btn peligro bloque" style="margin-top:10px" (click)="borrar()">{{ armado() ? 'Pulsa otra vez para borrar' : 'Borrar porte' }}</button> }
      </form>
    </div>
  }
  @if (decaVer(); as p) { <app-deca [porte]="p" (cerrar)="decaVer.set(null)" /> }`,
})
export class AgendaComponent {
  conceptoAuto = conceptoAuto;
  m = inject(MaestrosService);
  private srv = inject(ServiciosService);
  private http = inject(HttpClient);
  hoy = diaLocal(); fechaLarga = fechaLarga; ruta = rutaTxt; hhmm = hhmm;
  tipos = TIPOS_SERVICIO; tiposL = Object.entries(TIPOS_SERVICIO) as [TipoServicio, string][];
  estados: Record<string, string> = { pendiente: 'Pendiente', encurso: 'En curso', hecho: 'Hecho', anulado: 'Anulado' };

  dia = signal(diaLocal());
  portes = signal<Porte[]>([]);        // semana visible + 30 días siguientes
  form = signal<FormPorte | null>(null); actual = signal<Porte | null>(null);
  error = signal(''); armado = signal(false); decaVer = signal<Porte | null>(null);

  delDia = computed(() => this.portes().filter(p => p.fecha === this.dia()));
  sinDeca = computed(() => this.delDia().filter(p => !p.deca_numero && p.estado !== 'hecho'));
  grupos = computed(() => {
    const g = new Map<string, Porte[]>();
    for (const p of this.delDia()) g.set(p.conductor_id, [...(g.get(p.conductor_id) ?? []), p]);
    return [...g.entries()].map(([id, l]) => ({ id, nombre: this.m.nombreUsuario(id) + (l[0].vehiculo_id ? ', ' + this.m.nombreVehiculo(l[0].vehiculo_id) : ''),
      portes: l.sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99')) })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  });
  libres = computed(() => this.m.conductores().filter(u => !this.delDia().some(p => p.conductor_id === u.id)).map(u => u.nombre));
  proximo = computed(() => this.portes().map(p => p.fecha).filter(f => f > this.dia()).sort()[0] ?? null);
  semana = computed(() => {
    const [y, mm, d] = this.dia().split('-').map(Number);
    const lunes = sumarDias(this.dia(), -((new Date(y, mm - 1, d).getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const dia = sumarDias(lunes, i); const [a, b, c] = dia.split('-').map(Number);
      return { dia, n: this.portes().filter(p => p.fecha === dia).length,
        txt: `${new Date(a, b - 1, c).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')} ${c}` };
    });
  });

  tablero = computed(() => this.semana().map(d => ({ ...d,
    portes: this.portes().filter(p => p.fecha === d.dia && p.estado !== 'anulado').sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99')) })));
  sinDecaSemana = computed(() => this.tablero().reduce((n, d) => n + d.portes.filter(p => !p.deca_numero && p.estado !== 'hecho').length, 0));
  sumar = sumarDias;
  enSemana(d: string) { return this.semana().some(x => x.dia === d); }

  constructor() { this.m.cargar(); this.cargar(); }

  async cargar() {
    const r = await this.srv.portes(sumarDias(this.dia(), -7), sumarDias(this.dia(), 35));
    this.portes.set(r.portes);
  }
  irA(d: string) { if (!d) return; const recargar = Math.abs(new Date(d).getTime() - new Date(this.dia()).getTime()) > 6 * 86400000; this.dia.set(d); if (recargar) this.cargar(); }
  mover(n: number) { this.irA(sumarDias(this.dia(), n)); }

  abrir(p?: Porte) {
    this.error.set(''); this.armado.set(false); this.actual.set(p ?? null);
    this.form.set({ id: p?.id, fecha: p?.fecha ?? this.dia(), hora: p?.hora ?? '', conductor_id: p?.conductor_id ?? '', vehiculo_id: p?.vehiculo_id ?? '',
      cliente_id: p?.cliente_id ?? '', tipo: p?.tipo ?? 'entrega', maquina: p?.maquina ?? '', ctr: p?.ctr ?? '', maq: p?.maq ?? '', chasis: p?.chasis ?? '',
      origen: p?.origen ?? '', destino: p?.destino ?? '', importe: p?.importe ?? null, concepto: p?.concepto ?? '', notas: p?.notas ?? '', emitir_deca: !p?.deca_numero });
  }
  camionHabitual() { const f = this.form()!; const v = this.m.camionDe(f.conductor_id); if (v) f.vehiculo_id = v; }

  async guardar() {
    const f = this.form()!; this.error.set('');
    if (!f.conductor_id || !f.cliente_id) { this.error.set('Elige conductor y cliente'); return; }
    if (f.emitir_deca && (!f.origen.trim() || !f.destino.trim() || !f.vehiculo_id)) { this.error.set('Para el DeCA hacen falta origen, destino y camión'); return; }
    const v = (s: string) => s.trim() || null;
    try {
      await this.srv.guardarPorte({ fecha: f.fecha, hora: f.hora || null, conductor_id: f.conductor_id, vehiculo_id: f.vehiculo_id || null,
        cliente_id: f.cliente_id, tipo: f.tipo, maquina: v(f.maquina), ctr: v(f.ctr), maq: v(f.maq), chasis: v(f.chasis), origen: v(f.origen), destino: v(f.destino),
        importe: f.importe || null, concepto: v(f.concepto), notas: v(f.notas), emitir_deca: f.emitir_deca }, f.id);
      this.form.set(null); this.dia.set(f.fecha); this.cargar();
    } catch (e) { this.error.set(textoError(e)); }
  }
  async borrar() {
    if (!this.armado()) { this.armado.set(true); return; }
    try { await firstValueFrom(this.http.delete(`/api/portes/${this.form()!.id}`)); this.form.set(null); this.cargar(); }
    catch (e) { this.error.set(textoError(e)); }
  }
  async emitirPendientes() {
    try {
      const r = await firstValueFrom(this.http.post<{ emitidos: number; fallidos: { motivo: string }[] }>(`/api/portes/deca-pendientes?fecha=${this.dia()}`, {}));
      if (r.fallidos.length) alert(`${r.emitidos} emitidos. ${r.fallidos.length} sin emitir: ${r.fallidos.map(x => x.motivo).join('; ')}`);
      this.cargar();
    } catch (e) { alert(textoError(e)); }
  }
}
