import { DesplegableComponent } from '../comun/desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { Fichaje, MesFichajes, TipoFichaje, Usuario } from '../core/modelos';
import { diaLocal, fechaLarga, hhmm, mesLocal, minutos, textoError, uuid } from '../core/util';

import { SelectorMesComponent } from '../comun/selector-mes.component';
import { mesLocal as mesActualSM } from '../core/util';
@Component({
  selector: 'app-fichajes',
  imports: [FormsModule, DesplegableComponent, SelectorMesComponent],
  template: `
  <h1 class="titulo">{{ auth.gestion() ? 'Fichajes' : 'Mis fichajes' }}</h1>

  @if (auth.gestion() && usuarios().length) {
    <div class="chips">
      @for (u of usuarios(); track u.id) {
        <button class="chip" [attr.aria-pressed]="u.id === usuarioId()" (click)="elegir(u.id)">{{ u.nombre }}</button>
      }
    </div>
  }
  <div class="fila envuelve">
    <app-selector-mes [mes]="mes()" (mesChange)="cambiarMes($event)" [max]="mesActual" />
    <button class="chip" (click)="pdf()">PDF del mes</button>
    @if (datos()?.firmado_en) { <span class="pill ok">Firmado</span> }
    @else if (puedeFirmar()) { <button class="chip" (click)="firmando.set(true)">Firmar el mes</button> }
    @if (auth.encargado()) { <button class="chip" (click)="abrirCorreccion()">Añadir fichaje olvidado</button> }
  </div>

  @if (datos(); as d) {
    <div class="kpis">
      <div class="kpi lead"><b>{{ minutos(d.minutos_trabajo) }}</b><span>trabajado en {{ d.dias.length }} días</span></div>
      <div class="kpi"><b>{{ minutos(d.minutos_ordinarios) }}</b><span>ordinarias</span></div>
      <div class="kpi"><b>{{ minutos(d.minutos_extra) }}</b><span>extra</span></div>
    </div>
    @if (d.dias.length) {
      <div class="lista">
        @for (dia of diasInvertidos(); track dia.fecha) {
          <div class="dia">
            <div class="fila entre"><b>{{ fechaLarga(dia.fecha) }}</b><span class="importe">{{ minutos(dia.minutos_trabajo) }}</span></div>
            <div class="marcas">
              @for (f of dia.fichajes; track f.id) {
                <button class="mf" [class.corr]="f.origen === 'correccion'" [class.anul]="f.anulado"
                        [disabled]="!auth.encargado() || f.anulado" (click)="anular(f)"
                        [title]="f.motivo || ''">{{ et(f.tipo) }} {{ hhmm(f.ts) }}{{ f.origen === 'correccion' ? ' *' : '' }}</button>
              }
            </div>
            @if (dia.minutos_extra || dia.incompleto) {
              <div class="nota">{{ dia.minutos_extra ? minutos(dia.minutos_extra) + ' extra. ' : '' }}{{ dia.incompleto ? 'Falta fichar la salida.' : '' }}</div>
            }
          </div>
        }
      </div>
    } @else { <p class="nota">Sin fichajes este mes.</p> }
    <p class="nota">
      {{ auth.encargado() ? 'Toca un fichaje para anularlo: queda tachado, no se borra. Las correcciones llevan asterisco.'
                          : 'Tus fichajes no se pueden modificar. Si te equivocas, avisa al encargado para que lo corrija.' }}
    </p>
  } @else if (error()) { <p class="error">{{ error() }}</p> }

  @if (firmando()) {
    <div class="hoja-fondo">
      <div class="hoja">
        <div class="hoja-cab"><h2>Firmar el registro</h2><button class="x" (click)="firmando.set(false)" aria-label="Cerrar">✕</button></div>
        <p class="nota">Con tu firma confirmas que los fichajes de este mes reflejan tu jornada.</p>
        <canvas #lienzo class="firma" (pointerdown)="trazo($event, 'ini')" (pointermove)="trazo($event, 'mov')" (pointerup)="trazo($event, 'fin')"></canvas>
        <div class="acciones">
          <button class="btn" (click)="limpiarFirma()">Borrar</button>
          <button class="btn primario crece" (click)="guardarFirma()">Firmar</button>
        </div>
      </div>
    </div>
  }

  @if (corrigiendo()) {
    <div class="hoja-fondo">
      <form class="hoja" (ngSubmit)="guardarCorreccion()">
        <div class="hoja-cab"><h2>Añadir fichaje olvidado</h2><button type="button" class="x" (click)="corrigiendo.set(false)" aria-label="Cerrar">✕</button></div>
        <p class="nota">Queda registrado como corrección, con tu nombre, la fecha y el motivo. No borra nada.</p>
        <div class="dos">
          <label class="campo"><span>Tipo</span>
            <app-desplegable name="t" [(ngModel)]="corr.tipo" [opciones]="opcTipos" etiqueta="Tipo" /></label>
          <label class="campo"><span>Hora</span><input name="h" type="time" [(ngModel)]="corr.hora" required></label>
        </div>
        <label class="campo"><span>Día</span><input name="d" type="date" [(ngModel)]="corr.dia" required></label>
        <label class="campo"><span>Motivo</span><textarea name="m" [(ngModel)]="corr.motivo" required placeholder="Ej. Se olvidó fichar la salida; confirmado con el tacógrafo"></textarea></label>
        @if (errorHoja()) { <p class="error">{{ errorHoja() }}</p> }
        <button class="btn primario bloque">Añadir</button>
      </form>
    </div>
  }`,
})
export class FichajesComponent {
  mesActual = mesActualSM();
  auth = inject(AuthService);
  private http = inject(HttpClient);
  private datosSrv = inject(DatosService);

  hhmm = hhmm; minutos = minutos; fechaLarga = fechaLarga;
  etiquetas: Record<TipoFichaje, string> = { entrada: 'Entrada', pausa: 'Pausa', reanudar: 'Vuelta', salida: 'Salida' };
  et = (t: string) => this.etiquetas[t as TipoFichaje] ?? t;
  tipos: TipoFichaje[] = ['entrada', 'pausa', 'reanudar', 'salida'];
  opcTipos = this.tipos.map(k => ({ valor: k, texto: this.etiquetas[k] }));

  usuarios = signal<Usuario[]>([]);
  usuarioId = signal(this.auth.usuario()!.id);
  mes = signal(mesLocal());
  datos = signal<MesFichajes | null>(null);
  error = signal('');
  diasInvertidos = computed(() => [...(this.datos()?.dias ?? [])].reverse());
  puedeFirmar = computed(() => this.usuarioId() === this.auth.usuario()?.id && this.mes() < mesLocal());

  firmando = signal(false);
  lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private dibujando = false; private ultimo: [number, number] | null = null; private trazado = false;

  corrigiendo = signal(false);
  errorHoja = signal('');
  corr = { tipo: 'salida' as TipoFichaje, hora: '', dia: '', motivo: '' };

  constructor() {
    if (this.auth.gestion()) {
      this.datosSrv.obtener<Usuario[]>('/api/usuarios', 'usuarios').then(r => this.usuarios.set(r.datos.filter(u => u.activo))).catch(() => {});
    }
    this.cargar();
  }

  elegir(id: string) { this.usuarioId.set(id); this.cargar(); }
  cambiarMes(m: string) { if (m) { this.mes.set(m); this.cargar(); } }

  async cargar() {
    this.error.set('');
    const q = `/api/fichajes/mes?mes=${this.mes()}&usuario_id=${this.usuarioId()}`;
    try { this.datos.set((await this.datosSrv.obtener<MesFichajes>(q, `mes:${this.usuarioId()}:${this.mes()}`)).datos); }
    catch (e) { this.datos.set(null); this.error.set(textoError(e)); }
  }

  async pdf() {
    try {
      const b = await firstValueFrom(this.http.get(`/api/fichajes/informe.pdf?mes=${this.mes()}&usuario_id=${this.usuarioId()}`, { responseType: 'blob' }));
      const url = URL.createObjectURL(b);
      const a = document.createElement('a');
      a.href = url; a.download = `registro-jornada-${this.mes()}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { alert(textoError(e)); }
  }

  async anular(f: Fichaje) {
    const motivo = prompt(`Anular ${this.etiquetas[f.tipo as TipoFichaje].toLowerCase()} de las ${hhmm(f.ts)}. Indica el motivo:`);
    if (!motivo || motivo.trim().length < 5) return;
    try {
      await firstValueFrom(this.http.post(`/api/fichajes/${f.id}/anular`, { id: uuid(), motivo: motivo.trim() }));
      this.cargar();
    } catch (e) { alert(textoError(e)); }
  }

  abrirCorreccion() {
    this.corr = { tipo: 'salida', hora: '', dia: this.mes() === mesLocal() ? diaLocal() : `${this.mes()}-01`, motivo: '' };
    this.errorHoja.set('');
    this.corrigiendo.set(true);
  }

  async guardarCorreccion() {
    this.errorHoja.set('');
    const [y, m, d] = this.corr.dia.split('-').map(Number);
    const [h, mi] = this.corr.hora.split(':').map(Number);
    if (!y || isNaN(h)) { this.errorHoja.set('Indica día y hora'); return; }
    try {
      await firstValueFrom(this.http.post('/api/fichajes/correccion', {
        id: uuid(), usuario_id: this.usuarioId(), tipo: this.corr.tipo, ts: new Date(y, m - 1, d, h, mi).toISOString(),
        motivo: this.corr.motivo.trim(),
      }));
      this.corrigiendo.set(false);
      this.cargar();
    } catch (e) { this.errorHoja.set(textoError(e)); }
  }

  // ── Firma ──
  trazo(ev: PointerEvent, fase: 'ini' | 'mov' | 'fin') {
    const c = this.lienzo()?.nativeElement; if (!c) return;
    const ctx = c.getContext('2d')!;
    if (c.width !== c.clientWidth) { c.width = c.clientWidth; c.height = c.clientHeight; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    const r = c.getBoundingClientRect(); const p: [number, number] = [ev.clientX - r.left, ev.clientY - r.top];
    if (fase === 'ini') { this.dibujando = true; this.ultimo = p; c.setPointerCapture(ev.pointerId); return; }
    if (fase === 'fin') { this.dibujando = false; return; }
    if (!this.dibujando || !this.ultimo) return;
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#14202A';
    ctx.beginPath(); ctx.moveTo(...this.ultimo); ctx.lineTo(...p); ctx.stroke();
    this.ultimo = p; this.trazado = true;
  }

  limpiarFirma() {
    const c = this.lienzo()?.nativeElement; if (!c) return;
    const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); this.trazado = false;
  }

  async guardarFirma() {
    const c = this.lienzo()?.nativeElement;
    if (!c || !this.trazado) { alert('Firma en el recuadro'); return; }
    try {
      await firstValueFrom(this.http.post('/api/fichajes/firma', { mes: this.mes(), firma_png_base64: c.toDataURL('image/png') }));
      this.firmando.set(false);
      this.cargar();
    } catch (e) { alert(textoError(e)); }
  }
}
