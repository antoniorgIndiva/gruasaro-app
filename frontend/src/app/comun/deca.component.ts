import { Component, ElementRef, effect, inject, input, output, viewChild } from '@angular/core';
import QRCode from 'qrcode';
import { MaestrosService } from '../core/maestros.service';
import { Porte } from '../core/modelos';
import { fechaLarga } from '../core/util';

/** Muestra el DeCA de un porte con su código QR para enseñarlo en un control. */
@Component({
  selector: 'app-deca',
  template: `
  <div class="hoja-fondo encima" (click)="fondo($event)">
    <div class="hoja">
      <div class="hoja-cab"><h2>DeCA</h2><button class="x" (click)="cerrar.emit()" aria-label="Cerrar">✕</button></div>
      @if (porte().deca_simulado) { <div class="aviso malo">Documento SIMULADO para pruebas. No vale ante la inspección.</div> }
      <div class="ruta">{{ porte().deca_numero }}</div>
      <div class="qrbox"><canvas #qr></canvas></div>
      <dl class="kv">
        <dt>Cargador</dt><dd>{{ m.nombreCliente(porte().cliente_id) }}</dd>
        <dt>Transportista</dt><dd>{{ m.empresa()?.titular || 'Grúas Aro' }}{{ m.empresa()?.nif ? ' (' + m.empresa()!.nif + ')' : '' }}</dd>
        <dt>Origen</dt><dd>{{ porte().origen || '—' }}</dd>
        <dt>Destino</dt><dd>{{ porte().destino || '—' }}</dd>
        <dt>Mercancía</dt><dd>{{ porte().maquina || 'Maquinaria' }}{{ porte().maq ? ' (' + porte().maq + ')' : '' }}</dd>
        <dt>Vehículo</dt><dd>{{ m.nombreVehiculo(porte().vehiculo_id) }}</dd>
        <dt>Fecha</dt><dd>{{ fechaLarga(porte().fecha) }}</dd>
      </dl>
    </div>
  </div>`,
})
export class DecaComponent {
  m = inject(MaestrosService);
  porte = input.required<Porte>();
  cerrar = output<void>();
  qr = viewChild<ElementRef<HTMLCanvasElement>>('qr');
  fechaLarga = fechaLarga;

  constructor() {
    effect(() => {
      const c = this.qr()?.nativeElement, url = this.porte().deca_url;
      if (c && url) QRCode.toCanvas(c, url, { width: 220, margin: 1 }).catch(() => {});
    });
  }
  fondo(e: MouseEvent) { if (e.target === e.currentTarget) this.cerrar.emit(); }
}
