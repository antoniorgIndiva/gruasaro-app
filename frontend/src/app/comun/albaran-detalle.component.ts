import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ArchivosService } from '../core/archivos.service';
import { Recorrido, RecorridoComponent } from './recorrido.component';
import { AuthService } from '../core/auth.service';
import { MaestrosService } from '../core/maestros.service';
import { Albaran, TIPOS_SERVICIO } from '../core/modelos';
import { eur, fechaLarga, rutaTxt, textoError } from '../core/util';

@Component({
  selector: 'app-albaran-detalle',
  imports: [RecorridoComponent],
  template: `
  <div class="hoja-fondo" (click)="fondo($event)">
    <div class="hoja">
      <div class="hoja-cab"><h2>Albarán {{ a().numero ?? '(sin enviar)' }}</h2><button class="x" (click)="cerrar.emit(false)" aria-label="Cerrar">✕</button></div>
      @if (a().pendiente) { <div class="aviso">Guardado en el móvil. Se enviará al servidor en cuanto haya cobertura.</div> }
      <div class="tarjeta">
        <div class="fila entre"><b>{{ tipos[a().tipo] }}, {{ fechaLarga(a().fecha) }}{{ a().hora ? ', ' + a().hora : '' }}</b>
          @if (auth.gestion()) {
            <span class="pill" [class.ok]="a().factura_id" [class.aviso-p]="!a().con_firma && !a().factura_id">{{ a().factura_id ? 'Facturado' : a().con_firma ? 'Por facturar' : 'Sin firma' }}</span>
          } @else if (!a().con_firma) { <span class="pill aviso-p">Sin firma</span> }</div>
        <dl class="kv">
          <dt>Cliente</dt><dd>{{ m.nombreCliente(a().cliente_id) }}</dd>
          <dt>Máquina</dt><dd>{{ a().maquina || '—' }}</dd>
          <dt>C.T.R.</dt><dd>{{ a().ctr || '—' }}</dd>
          <dt>MAQ.</dt><dd>{{ a().maq || '—' }}</dd>
          <dt>Carga y descarga</dt><dd>{{ ruta(a()) }}</dd>
          <dt>Km / espera</dt><dd>{{ a().km || 0 }} km{{ a().horas_espera ? ', ' + a().horas_espera + ' h de espera' : '' }}</dd>
          <dt>Conductor</dt><dd>{{ m.nombreUsuario(a().conductor_id) }}</dd>
          <dt>Camión</dt><dd>{{ m.nombreVehiculo(a().vehiculo_id) }}</dd>
          <dt>Receptor</dt><dd>{{ a().receptor || '—' }}{{ a().receptor_dni ? ' (' + a().receptor_dni + ')' : '' }}</dd>
          <dt>Importe</dt><dd><b>{{ eur(a().importe) }}</b> <span class="nota">{{ a().importe_manual ? 'pactado' : 'según tarifa' }}</span></dd>
        </dl>
        @if (a().observaciones) { <p><b>Observaciones:</b> {{ a().observaciones }}</p> }
        @if (fotos().length) { <div class="fotos">@for (f of fotos(); track $index) { <a [href]="f" target="_blank"><img [src]="f" alt="Foto {{ $index + 1 }}"></a> }</div> }
        @if (firma()) { <h3>Firma</h3><img class="firma-img" [src]="firma()" alt="Firma del receptor"> }
      </div>
      @if (!a().pendiente) {
        <div class="acciones">
          <button class="btn primario" (click)="pdf()">PDF del albarán</button>
          <a class="btn" [href]="whatsapp()" target="_blank" rel="noopener">WhatsApp</a>
          @if (m.cliente(a().cliente_id)?.email) { <a class="btn" [href]="email()">Email</a> }
          @if (a().vehiculo_id) { <button class="btn" (click)="verTrayecto()" [disabled]="cargandoRuta()">{{ cargandoRuta() ? 'Pidiendo a Cartrack…' : trayecto() ? 'Ocultar trayecto' : 'Trayecto real' }}</button> }
        </div>
        @if (trayecto(); as r) { <h3>Trayecto real (Cartrack)</h3><app-recorrido [datos]="r" /> }
        @if (errorRuta()) { <p class="error">{{ errorRuta() }}</p> }
        @if (auth.gestion() && !a().factura_id) {
          <div class="acciones"><button class="btn peligro" (click)="borrar()">{{ armado() ? 'Pulsa otra vez para borrar' : 'Borrar albarán' }}</button></div>
        }
        @if (error()) { <p class="error">{{ error() }}</p> }
      }
    </div>
  </div>`,
})
export class AlbaranDetalleComponent implements OnInit, OnDestroy {
  m = inject(MaestrosService);
  auth = inject(AuthService);
  private arch = inject(ArchivosService);
  private http = inject(HttpClient);
  trayecto = signal<Recorrido | null>(null);
  cargandoRuta = signal(false);
  errorRuta = signal('');

  async verTrayecto() {
    if (this.trayecto()) { this.trayecto.set(null); return; }
    this.cargandoRuta.set(true); this.errorRuta.set('');
    try { this.trayecto.set(await firstValueFrom(this.http.get<Recorrido>(`/api/cartrack/ruta-albaran/${this.a().id}`))); }
    catch (e) { this.errorRuta.set(textoError(e)); }
    finally { this.cargandoRuta.set(false); }
  }
  a = input.required<Albaran>();
  cerrar = output<boolean>();
  tipos = TIPOS_SERVICIO; eur = eur; fechaLarga = fechaLarga; ruta = rutaTxt;
  fotos = signal<string[]>([]); firma = signal<string | null>(null);
  armado = signal(false); error = signal('');

  async ngOnInit() {
    const a = this.a(); if (a.pendiente) return;
    if (a.con_firma) this.firma.set(await this.arch.urlImagen(`/api/albaranes/${a.id}/firma`));
    const l: string[] = [];
    for (let i = 1; i <= a.num_fotos; i++) { const u = await this.arch.urlImagen(`/api/albaranes/${a.id}/fotos/${i}`); if (u) l.push(u); }
    this.fotos.set(l);
  }
  ngOnDestroy() { [...this.fotos(), this.firma()].forEach(u => u && URL.revokeObjectURL(u)); }

  private texto() {
    const a = this.a();
    return `Albarán ${a.numero} de Grúas Aro (${fechaLarga(a.fecha)}): ${this.tipos[a.tipo]} de ${a.maquina || 'maquinaria'}, ${rutaTxt(a)}. Importe: ${eur(a.importe)}.${a.receptor ? ' Recibido por ' + a.receptor + '.' : ''}`;
  }
  whatsapp() {
    const tel = (this.m.cliente(this.a().cliente_id)?.telefono ?? '').replace(/\D/g, '');
    return `https://wa.me/${tel ? (tel.length === 9 ? '34' + tel : tel) : ''}?text=${encodeURIComponent(this.texto())}`;
  }
  email() {
    const c = this.m.cliente(this.a().cliente_id);
    return `mailto:${c?.email}?subject=${encodeURIComponent('Albarán Grúas Aro nº ' + this.a().numero)}&body=${encodeURIComponent(this.texto() + '\n\nUn saludo,\nGrúas Aro')}`;
  }
  pdf() { this.arch.compartir(`/api/albaranes/${this.a().id}/pdf`, `albaran-${this.a().numero}.pdf`, 'Albarán Grúas Aro'); }

  async borrar() {
    if (!this.armado()) { this.armado.set(true); return; }
    try { await firstValueFrom(this.http.delete(`/api/albaranes/${this.a().id}`)); this.cerrar.emit(true); }
    catch (e) { this.error.set(textoError(e)); }
  }
  fondo(e: MouseEvent) { if (e.target === e.currentTarget) this.cerrar.emit(false); }
}
