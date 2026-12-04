import { DesplegableComponent } from './desplegable.component';
import { Component, OnInit, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../core/auth.service';
import { MaestrosService } from '../core/maestros.service';
import { Jornada, Porte, TIPOS_SERVICIO, TipoServicio } from '../core/modelos';
import { SincroService } from '../core/sincro.service';
import { comprimirImagen, diaLocal, eur, textoError, uuid, conceptoAuto } from '../core/util';
import { ClienteSelectComponent } from './cliente-select.component';
import { FirmaComponent } from './firma.component';
import { VisorFotosComponent } from './visor-fotos.component';

/** Albarán digital: se guarda en el móvil y se envía solo (también sin cobertura). */
@Component({
  selector: 'app-albaran-form',
  imports: [FormsModule, DesplegableComponent, FirmaComponent, ClienteSelectComponent, VisorFotosComponent],
  template: `
  <div class="hoja-fondo">
    <form class="hoja" (ngSubmit)="guardar()">
      <div class="hoja-cab"><h2>{{ porte() ? 'Hacer porte' : 'Nuevo porte' }}</h2><button type="button" class="x" (click)="cerrar.emit(false)" aria-label="Cerrar">✕</button></div>
      <div class="dos">
        @if (auth.gestion() && !jornada()) { <label class="campo"><span>Día</span><input name="fecha" type="date" [(ngModel)]="f.fecha" required></label> }
        <label class="campo"><span>Hora</span><input name="hora" type="time" [(ngModel)]="f.hora"></label>
      </div>
      @if (!jornada()) {
        <div class="dos">
          @if (auth.gestion()) {
            <label class="campo"><span>Conductor</span><app-desplegable name="cond" [(ngModel)]="f.conductor_id" (ngModelChange)="ponerCamion()" [opciones]="m.opcConductores()" etiqueta="Conductor" /></label>
          }
          <label class="campo"><span>Camión</span><app-desplegable name="veh" [(ngModel)]="f.vehiculo_id" [opciones]="m.opcVehiculos()" vacio="Sin indicar" etiqueta="Camión" /></label>
        </div>
      }
      <label class="campo"><span>Cliente</span><app-cliente-select [(valor)]="f.cliente_id" /></label>
      <div class="campo"><span>Tipo</span>
        <div class="seg" role="group" aria-label="Tipo de porte">
          @for (t of tipos; track t[0]) { <button type="button" [attr.aria-pressed]="f.tipo === t[0]" (click)="f.tipo = t[0]">{{ t[1] }}</button> }
        </div>
      </div>
      <label class="campo"><span>Máquina</span><input name="maquina" [(ngModel)]="f.maquina" placeholder="Ej. Manipulador JCB 536-70"></label>
      <div class="dos">
        <label class="campo"><span>C.T.R.</span><input name="ctr" [(ngModel)]="f.ctr" placeholder="Matrícula del tractor"></label>
        <label class="campo"><span>MAQ.</span><input name="maq" [(ngModel)]="f.maq" placeholder="Matrícula de la máquina"></label>
      </div>
      <div class="dos">
        <label class="campo"><span>Origen</span><input name="o" [(ngModel)]="f.origen" placeholder="Dónde se carga"></label>
        <label class="campo"><span>Destino</span><input name="d" [(ngModel)]="f.destino" placeholder="Dónde se descarga"></label>
      </div>
      <label class="campo"><span>Importe (€)</span><input name="imp" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="f.importe" [placeholder]="importeTarifa() || 'Según tarifa'">
        <small>Vacío: según la tarifa del cliente.</small></label>
      <label class="campo"><span>Concepto para el albarán</span>
        <textarea name="concepto" rows="2" [ngModel]="f.concepto || conceptoAuto(f, f.fecha, f.horas_espera)"
          (ngModelChange)="f.concepto = $event.trim() === conceptoAuto(f, f.fecha, f.horas_espera) ? '' : $event"></textarea>
        @if (f.concepto) { <small>Escrito a mano. <button type="button" class="enlace" (click)="f.concepto = ''">Volver a rellenarlo solo</button></small> }
        @else { <small>Se rellena solo con el tipo, la máquina, el origen y el destino. Puedes cambiarlo.</small> }</label>

      <h3 class="hoja-sec">Al hacer el porte</h3>
      <div class="dos">
        <label class="campo"><span>Km del porte</span><input name="km" type="number" inputmode="numeric" min="0" [(ngModel)]="f.km"></label>
        <label class="campo"><span>Horas de espera</span><input name="he" type="number" inputmode="decimal" step="0.25" min="0" [(ngModel)]="f.horas_espera"></label>
      </div>
      <div class="campo"><span>Fotos de la máquina</span>
        <label class="btn" style="display:inline-flex;align-items:center">Hacer o añadir fotos
          <input type="file" accept="image/*" capture="environment" multiple class="oculto" (change)="fotosElegidas($event)"></label>
        <div class="fotos">@for (src of fotos(); track $index) {
          <button type="button" class="foto-mini" (click)="verFoto.set($index)" [attr.aria-label]="'Ver foto ' + ($index + 1)"><img [src]="src" alt=""></button> }</div>
        <small>Hasta 3. Prueba del estado de la máquina al cargar o descargar. Toca una foto para verla en grande o eliminarla.</small>
        <app-visor-fotos [fotos]="fotos()" [(indice)]="verFoto" [borrable]="true" (borrar)="quitarFoto($event)" />
      </div>
      <div class="dos">
        <label class="campo"><span>Receptor</span><input name="rec" [(ngModel)]="f.receptor" placeholder="Quien recibe o entrega"></label>
        <label class="campo"><span>DNI/NIF del receptor</span><input name="dni" [(ngModel)]="f.receptor_dni"></label>
      </div>
      <div class="campo"><span>Firma del receptor</span><app-firma /></div>
      <label class="campo"><span>Observaciones</span><textarea name="obs" [(ngModel)]="f.observaciones" placeholder="Daños visibles, golpes, falta de combustible…"></textarea></label>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <button class="btn primario bloque" [disabled]="guardando()">Guardar porte</button>
    </form>
  </div>`,
})
export class AlbaranFormComponent implements OnInit {
  auth = inject(AuthService);
  m = inject(MaestrosService);
  private sincro = inject(SincroService);
  porte = input<Porte | null>(null);
  jornada = input<Jornada | null>(null);
  cerrar = output<boolean>();
  firma = viewChild.required(FirmaComponent);
  tipos = Object.entries(TIPOS_SERVICIO) as [TipoServicio, string][];
  conceptoAuto = conceptoAuto;

  f = {
    cliente_id: '', tipo: 'entrega' as TipoServicio, maquina: '', ctr: '', maq: '', origen: '', destino: '', concepto: '',
    km: null as number | null, horas_espera: null as number | null, importe: null as number | null,
    hora: new Date().toTimeString().slice(0, 5), receptor: '', receptor_dni: '', observaciones: '',
    conductor_id: '', vehiculo_id: '', fecha: diaLocal(),
  };
  fotos = signal<string[]>([]);
  verFoto = signal<number | null>(null);
  error = signal(''); guardando = signal(false);

  ngOnInit() {
    const p = this.porte();
    if (p) Object.assign(this.f, { cliente_id: p.cliente_id, tipo: p.tipo, maquina: p.maquina ?? '', ctr: p.ctr ?? '', maq: p.maq ?? '',
      origen: p.origen ?? '', destino: p.destino ?? '', importe: p.importe ?? null, concepto: p.concepto ?? '' });
    this.f.conductor_id = this.auth.usuario()?.id ?? '';
    this.f.vehiculo_id = this.jornada()?.vehiculo_id ?? p?.vehiculo_id ?? this.m.camionDe(this.f.conductor_id);
  }

  /** Al cambiar de conductor se pone su camión habitual. */
  ponerCamion() { const v = this.m.camionDe(this.f.conductor_id); if (v) this.f.vehiculo_id = v; }

  async fotosElegidas(ev: Event) {
    const inp = ev.target as HTMLInputElement;
    for (const file of Array.from(inp.files ?? [])) {
      if (this.fotos().length >= 3) { alert('Máximo 3 fotos por albarán'); break; }
      try { const d = await comprimirImagen(file); this.fotos.update(l => [...l, d]); } catch { alert('No se ha podido leer una foto'); }
    }
    inp.value = '';
  }
  quitarFoto(i: number) { this.fotos.update(l => l.filter((_, j) => j !== i)); }

  async guardar() {
    this.error.set('');
    if (!this.f.cliente_id) { this.error.set('Elige el cliente'); return; }
    this.guardando.set(true);
    const id = uuid();
    const vacio = (s: string) => s.trim() || null;
    const cuerpo = {
      id, creado_en: new Date().toISOString(), hora: this.f.hora || null, cliente_id: this.f.cliente_id, tipo: this.f.tipo,
      maquina: vacio(this.f.maquina), ctr: vacio(this.f.ctr), maq: vacio(this.f.maq), origen: vacio(this.f.origen), destino: vacio(this.f.destino),
      km: this.f.km ?? 0, horas_espera: this.f.horas_espera ?? 0, importe: this.f.importe || null,
      receptor: vacio(this.f.receptor), receptor_dni: vacio(this.f.receptor_dni), observaciones: vacio(this.f.observaciones), concepto: vacio(this.f.concepto),
      vehiculo_id: this.f.vehiculo_id || null, jornada_id: this.jornada()?.id ?? null, porte_id: this.porte()?.id ?? null,
      firma: this.firma().png(), fotos: this.fotos(),
      ...(this.auth.gestion() && !this.jornada() ? { conductor_id: this.f.conductor_id || null, fecha: this.f.fecha || null } : {}),
    };
    try {
      await this.sincro.registrar({ id, metodo: 'POST', url: '/api/albaranes', cuerpo, descripcion: `Albarán de ${this.m.nombreCliente(this.f.cliente_id)}` });
      this.cerrar.emit(true);
    } catch (e) { this.error.set(textoError(e)); }
    finally { this.guardando.set(false); }
  }

  /** Vista previa del importe con la tarifa (para el placeholder). */
  importeTarifa() { return this.f.cliente_id ? eur(this.m.tarifa(this.f.cliente_id, this.f.km ?? 0, this.f.horas_espera ?? 0)) : ''; }
}

