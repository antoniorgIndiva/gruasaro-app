import { DesplegableComponent } from './desplegable.component';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ArchivosService } from '../core/archivos.service';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../core/auth.service';
import { MaestrosService } from '../core/maestros.service';
import { Albaran, Jornada, Porte, TIPOS_SERVICIO, TipoServicio } from '../core/modelos';
import { SincroService } from '../core/sincro.service';
import { comprimirImagen, diaLocal, textoError, uuid, conceptoAuto } from '../core/util';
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
      <div class="hoja-cab"><h2>{{ albaran() ? 'Editar porte' + (albaran()!.numero ? ' (albarán ' + albaran()!.numero + ')' : '') : porte() ? 'Hacer porte' : 'Nuevo porte' }}</h2><button type="button" class="x" (click)="cerrar.emit(false)" aria-label="Cerrar">✕</button></div>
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
      <label class="campo"><span>Nº chasis</span><input name="chasis" [(ngModel)]="f.chasis" maxlength="40" placeholder="Número de chasis o de serie de la máquina"></label>
      <div class="dos">
        <label class="campo"><span>Origen</span><input name="o" [(ngModel)]="f.origen" placeholder="Dónde se carga"></label>
        <label class="campo"><span>Destino</span><input name="d" [(ngModel)]="f.destino" placeholder="Dónde se descarga"></label>
      </div>
      <label class="campo"><span>Importe (€)</span><input name="imp" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="f.importe" placeholder="Precio del porte, sin IVA" required></label>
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
        <div class="fotos">@for (src of srcFotos(); track $index) {
          <button type="button" class="foto-mini" (click)="verFoto.set($index)" [attr.aria-label]="'Ver foto ' + ($index + 1)"><img [src]="src" alt=""></button> }</div>
        <small>Hasta 3. Prueba del estado de la máquina al cargar o descargar. Toca una foto para verla en grande o eliminarla.</small>
        <app-visor-fotos [fotos]="srcFotos()" [(indice)]="verFoto" [borrable]="true" (borrar)="quitarFoto($event)" />
      </div>
      <div class="dos">
        <label class="campo"><span>Receptor</span><input name="rec" [(ngModel)]="f.receptor" placeholder="Quien recibe o entrega"></label>
        <label class="campo"><span>DNI/NIF del receptor</span><input name="dni" [(ngModel)]="f.receptor_dni"></label>
      </div>
      <div class="campo"><span>Firma del receptor</span>
        @if (firmaPrevia() && !refirmar()) {
          <img class="firma-img" [src]="firmaPrevia()" alt="Firma del receptor">
          <button type="button" class="enlace nota" (click)="refirmar.set(true)">Firmar de nuevo</button>
        } @else { <app-firma /> }
      </div>
      <label class="campo"><span>Observaciones</span><textarea name="obs" [(ngModel)]="f.observaciones" placeholder="Daños visibles, golpes, falta de combustible…"></textarea></label>
      @if (error()) { <p class="error">{{ error() }}</p> }
      <button class="btn primario bloque" [disabled]="guardando()">{{ albaran() ? 'Guardar cambios' : 'Guardar porte' }}</button>
    </form>
  </div>`,
})
export class AlbaranFormComponent implements OnInit, OnDestroy {
  auth = inject(AuthService);
  m = inject(MaestrosService);
  private sincro = inject(SincroService);
  porte = input<Porte | null>(null);
  /** Albarán ya hecho que se va a corregir. */
  albaran = input<Albaran | null>(null);
  private http = inject(HttpClient);
  private arch = inject(ArchivosService);
  jornada = input<Jornada | null>(null);
  cerrar = output<boolean>();
  firma = viewChild(FirmaComponent);
  firmaPrevia = signal<string | null>(null); refirmar = signal(false);
  tipos = Object.entries(TIPOS_SERVICIO) as [TipoServicio, string][];
  conceptoAuto = conceptoAuto;

  f = {
    cliente_id: '', tipo: 'entrega' as TipoServicio, maquina: '', ctr: '', maq: '', chasis: '', origen: '', destino: '', concepto: '',
    km: null as number | null, horas_espera: null as number | null, importe: null as number | null,
    hora: new Date().toTimeString().slice(0, 5), receptor: '', receptor_dni: '', observaciones: '',
    conductor_id: '', vehiculo_id: '', fecha: diaLocal(),
  };
  /** Fotos: las que ya tenía el albarán (n = su número) y las nuevas (data). */
  fotos = signal<{ src: string; n?: number; data?: string }[]>([]);
  srcFotos = computed(() => this.fotos().map(f => f.src));
  verFoto = signal<number | null>(null);
  error = signal(''); guardando = signal(false);

  ngOnInit() {
    const a = this.albaran();
    if (a) { this.cargarAlbaran(a); return; }
    const p = this.porte();
    if (p) Object.assign(this.f, { cliente_id: p.cliente_id, tipo: p.tipo, maquina: p.maquina ?? '', ctr: p.ctr ?? '', maq: p.maq ?? '', chasis: p.chasis ?? '',
      origen: p.origen ?? '', destino: p.destino ?? '', importe: p.importe ?? null, concepto: p.concepto ?? '' });
    this.f.conductor_id = this.auth.usuario()?.id ?? '';
    this.f.vehiculo_id = this.jornada()?.vehiculo_id ?? p?.vehiculo_id ?? this.m.camionDe(this.f.conductor_id);
  }

  private async cargarAlbaran(a: Albaran) {
    Object.assign(this.f, { cliente_id: a.cliente_id, tipo: a.tipo, maquina: a.maquina ?? '', ctr: a.ctr ?? '', maq: a.maq ?? '', chasis: a.chasis ?? '',
      origen: a.origen ?? '', destino: a.destino ?? '', concepto: a.concepto ?? '', km: a.km || null, horas_espera: a.horas_espera || null,
      importe: a.importe || null, hora: a.hora ?? '', receptor: a.receptor ?? '', receptor_dni: a.receptor_dni ?? '',
      observaciones: a.observaciones ?? '', conductor_id: a.conductor_id, vehiculo_id: a.vehiculo_id ?? '', fecha: a.fecha });
    if (a.con_firma) this.firmaPrevia.set(await this.arch.urlImagen(`/api/albaranes/${a.id}/firma`));
    const l: { src: string; n: number }[] = [];
    for (let n = 1; n <= a.num_fotos; n++) { const u = await this.arch.urlImagen(`/api/albaranes/${a.id}/fotos/${n}`); if (u) l.push({ src: u, n }); }
    this.fotos.set(l);
  }
  ngOnDestroy() { [...this.fotos().filter(f => f.n).map(f => f.src), this.firmaPrevia()].forEach(u => u && URL.revokeObjectURL(u)); }

  /** Al cambiar de conductor se pone su camión habitual. */
  ponerCamion() { const v = this.m.camionDe(this.f.conductor_id); if (v) this.f.vehiculo_id = v; }

  async fotosElegidas(ev: Event) {
    const inp = ev.target as HTMLInputElement;
    for (const file of Array.from(inp.files ?? [])) {
      if (this.fotos().length >= 3) { alert('Máximo 3 fotos por albarán'); break; }
      try { const d = await comprimirImagen(file); this.fotos.update(l => [...l, { src: d, data: d }]); } catch { alert('No se ha podido leer una foto'); }
    }
    inp.value = '';
  }
  quitarFoto(i: number) { this.fotos.update(l => l.filter((_, j) => j !== i)); }

  async guardar() {
    this.error.set('');
    if (!this.f.cliente_id) { this.error.set('Elige el cliente'); return; }
    if (!this.f.importe || this.f.importe <= 0) { this.error.set('Pon el importe del porte'); return; }
    this.guardando.set(true);
    if (this.albaran()) { await this.guardarCambios(); return; }
    const id = uuid();
    const vacio = (s: string) => s.trim() || null;
    const cuerpo = {
      id, creado_en: new Date().toISOString(), hora: this.f.hora || null, cliente_id: this.f.cliente_id, tipo: this.f.tipo,
      maquina: vacio(this.f.maquina), ctr: vacio(this.f.ctr), maq: vacio(this.f.maq), chasis: vacio(this.f.chasis), origen: vacio(this.f.origen), destino: vacio(this.f.destino),
      km: this.f.km ?? 0, horas_espera: this.f.horas_espera ?? 0, importe: this.f.importe || null,
      receptor: vacio(this.f.receptor), receptor_dni: vacio(this.f.receptor_dni), observaciones: vacio(this.f.observaciones), concepto: vacio(this.f.concepto),
      vehiculo_id: this.f.vehiculo_id || null, jornada_id: this.jornada()?.id ?? null, porte_id: this.porte()?.id ?? null,
      firma: this.firma()?.png() ?? null, fotos: this.fotos().map(f => f.data!),
      ...(this.auth.gestion() && !this.jornada() ? { conductor_id: this.f.conductor_id || null, fecha: this.f.fecha || null } : {}),
    };
    try {
      await this.sincro.registrar({ id, metodo: 'POST', url: '/api/albaranes', cuerpo, descripcion: `Albarán de ${this.m.nombreCliente(this.f.cliente_id)}` });
      this.cerrar.emit(true);
    } catch (e) { this.error.set(textoError(e)); }
    finally { this.guardando.set(false); }
  }

  /** Corrección de un albarán ya enviado: va directa al servidor (hace falta conexión). */
  private async guardarCambios() {
    const a = this.albaran()!, vacio = (s: string) => s.trim() || null;
    const cuerpo = {
      hora: this.f.hora || null, cliente_id: this.f.cliente_id, tipo: this.f.tipo,
      maquina: vacio(this.f.maquina), ctr: vacio(this.f.ctr), maq: vacio(this.f.maq), chasis: vacio(this.f.chasis), origen: vacio(this.f.origen), destino: vacio(this.f.destino),
      km: this.f.km ?? 0, horas_espera: this.f.horas_espera ?? 0, importe: this.f.importe || null, concepto: vacio(this.f.concepto),
      receptor: vacio(this.f.receptor), receptor_dni: vacio(this.f.receptor_dni), observaciones: vacio(this.f.observaciones),
      vehiculo_id: this.f.vehiculo_id || null, firma: this.firma()?.png() ?? null,
      fotos_conservar: this.fotos().filter(f => f.n).map(f => f.n!), fotos_nuevas: this.fotos().filter(f => f.data).map(f => f.data!),
      ...(this.auth.gestion() ? { conductor_id: this.f.conductor_id || null, fecha: this.f.fecha || null } : {}),
    };
    try { await firstValueFrom(this.http.put(`/api/albaranes/${a.id}`, cuerpo)); this.cerrar.emit(true); }
    catch (e) { this.error.set(textoError(e)); }
    finally { this.guardando.set(false); }
  }

}

