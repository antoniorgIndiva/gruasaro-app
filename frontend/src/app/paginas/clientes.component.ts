import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DatosService } from '../core/datos.service';
import { Cliente } from '../core/modelos';
import { diasHasta, eur, textoError } from '../core/util';
import { Albaran, Factura } from '../core/modelos';

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

@Component({
  selector: 'app-clientes',
  imports: [FormsModule],
  template: `
  <div class="fila entre"><h1 class="titulo">Clientes</h1><button class="btn primario" (click)="abrir()">Nuevo cliente</button></div>
  <input type="search" class="buscar" placeholder="Buscar por nombre, CIF o población" [ngModel]="q()" (ngModelChange)="q.set($event)" aria-label="Buscar cliente">
  <label class="check"><input type="checkbox" [ngModel]="verBajas()" (ngModelChange)="verBajas.set($event)"> Mostrar dados de baja</label>
  <div class="lista">
    @for (c of filtrados(); track c.id) {
      <button class="item" (click)="verFicha(c)" [class.apagado]="!c.activo">
        <div class="crece"><div class="t">{{ c.nombre }}</div><div class="s">{{ linea(c) }}</div></div>
        @if (!c.activo) { <span class="pill">De baja</span> } @else if (!c.cif) { <span class="pill aviso-p">Sin CIF</span> }
      </button>
    } @empty { <p class="nota">{{ clientes().length ? 'Ningún cliente coincide con la búsqueda.' : 'Aún no hay clientes.' }}</p> }
  </div>

  @if (ficha(); as fc) {
    <div class="hoja-fondo"><div class="hoja">
      <div class="hoja-cab"><h2>{{ fc.c.nombre }}</h2><button class="x" (click)="ficha.set(null)" aria-label="Cerrar">✕</button></div>
      @if (!fc.c.activo) { <div class="aviso">Cliente dado de baja: no aparece al crear portes ni albaranes.</div> }
      <div class="tarjeta"><dl class="kv">
        <dt>CIF</dt><dd>@if (fc.c.cif) { {{ fc.c.cif }} } @else { <span class="pill aviso-p">Falta para facturar</span> }</dd>
        <dt>Contacto</dt><dd>{{ fc.c.contacto || '—' }}</dd><dt>Teléfono</dt><dd>{{ fc.c.telefono || '—' }}</dd>
        <dt>Email</dt><dd>{{ fc.c.email || '—' }}</dd>
        <dt>Dirección</dt><dd>{{ direccion(fc.c) }}</dd>
        <dt>Tarifa</dt><dd>{{ +fc.c.tarifa_servicio || +fc.c.tarifa_km || +fc.c.tarifa_hora ? eur(fc.c.tarifa_servicio) + ' por servicio, ' + eur(fc.c.tarifa_km) + '/km, ' + eur(fc.c.tarifa_hora) + '/h' : 'Precio a mano en cada albarán' }}</dd>
        <dt>Pago</dt><dd>{{ fc.c.dias_pago }} días</dd></dl>
        @if (fc.c.notas) { <p class="nota">{{ fc.c.notas }}</p> }</div>
      <div class="kpis">
        <div class="kpi"><b>{{ eur(fc.sinFacturar) }}</b><span>sin facturar ({{ fc.nSinFacturar }})</span></div>
        <div class="kpi"><b>{{ eur(fc.pendiente) }}</b><span>pendiente de cobro{{ fc.vencidas ? ', ' + fc.vencidas + ' vencidas' : '' }}</span></div>
      </div>
      <div class="acciones">
        <button class="btn primario" (click)="abrir(fc.c)">Editar</button>
        @if (fc.c.telefono) { <a class="btn" [href]="'tel:' + fc.c.telefono">Llamar</a> }
        @if (fc.c.email) { <a class="btn" [href]="'mailto:' + fc.c.email">Email</a> }
      </div>
    </div></div>
  }
  @if (form(); as f) {
    <div class="hoja-fondo">
      <form class="hoja" (ngSubmit)="guardar()">
        <div class="hoja-cab"><h2>{{ f.id ? 'Editar cliente' : 'Nuevo cliente' }}</h2><button type="button" class="x" (click)="form.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Nombre o razón social</span><input name="n" [(ngModel)]="f.nombre" required></label>
        <div class="dos">
          <label class="campo"><span>CIF / NIF</span><input name="c" [(ngModel)]="f.cif"></label>
          <label class="campo"><span>Persona de contacto</span><input name="co" [(ngModel)]="f.contacto"></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Teléfono</span><input name="t" type="tel" [(ngModel)]="f.telefono"></label>
          <label class="campo"><span>Email de facturación</span><input name="e" type="email" [(ngModel)]="f.email"></label>
        </div>
        <label class="campo"><span>Domicilio</span><input name="d" [(ngModel)]="f.direccion"></label>
        <div class="dos">
          <label class="campo"><span>Población</span><input name="p" [(ngModel)]="f.poblacion"></label>
          <label class="campo"><span>C.P.</span><input name="cp" inputmode="numeric" maxlength="5" [(ngModel)]="f.cp"></label>
        </div>
        <h3>Tarifa y cobro</h3>
        <div class="dos">
          <label class="campo"><span>Por servicio (€)</span><input name="ts" type="number" step="0.01" min="0" [(ngModel)]="f.tarifa_servicio"></label>
          <label class="campo"><span>Por km (€)</span><input name="tk" type="number" step="0.001" min="0" [(ngModel)]="f.tarifa_km"></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Por hora de espera (€)</span><input name="th" type="number" step="0.01" min="0" [(ngModel)]="f.tarifa_hora"></label>
          <label class="campo"><span>Días para pagar</span><input name="dp" type="number" min="0" [(ngModel)]="f.dias_pago"></label>
        </div>
        <label class="campo"><span>Notas</span><textarea name="no" [(ngModel)]="f.notas"></textarea></label>
        @if (f.id) { <label class="check"><input type="checkbox" name="a" [(ngModel)]="f.activo"> Cliente activo</label> }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primario bloque">{{ duplicado() ? 'Guardar igualmente' : f.id ? 'Guardar cambios' : 'Dar de alta' }}</button>
      </form>
    </div>
  }`,
})
export class ClientesComponent {
  private http = inject(HttpClient);
  private datos = inject(DatosService);
  clientes = signal<Cliente[]>([]);
  q = signal('');
  verBajas = signal(false);
  form = signal<Partial<Cliente> | null>(null);
  error = signal('');
  duplicado = signal(false);
  eur = eur;
  direccion(c: Cliente) { return [c.direccion, [c.cp, c.poblacion].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '—'; }
  ficha = signal<{ c: Cliente; sinFacturar: number; nSinFacturar: number; pendiente: number; vencidas: number } | null>(null);

  async verFicha(c: Cliente) {
    this.ficha.set({ c, sinFacturar: 0, nSinFacturar: 0, pendiente: 0, vencidas: 0 });
    try {
      const [a, f] = await Promise.all([
        firstValueFrom(this.http.get<Albaran[]>(`/api/albaranes?cliente_id=${c.id}&sin_facturar=true`)),
        firstValueFrom(this.http.get<Factura[]>(`/api/facturas?cliente_id=${c.id}`)),
      ]);
      const pend = f.filter(x => x.estado === 'emitida' && !x.rectificativa);
      this.ficha.set({ c, sinFacturar: a.reduce((s, x) => s + +x.importe, 0), nSinFacturar: a.length,
        pendiente: pend.reduce((s, x) => s + +x.total, 0), vencidas: pend.filter(x => (diasHasta(x.vencimiento) ?? 0) < 0).length });
    } catch { /* sin conexión: solo datos básicos */ }
  }

  filtrados = computed(() => {
    const t = norm(this.q().trim());
    return this.clientes().filter(c => (this.verBajas() || c.activo) && (!t || [c.nombre, c.cif, c.poblacion].some(x => norm(x).includes(t))));
  });

  constructor() { this.cargar(); }

  async cargar() {
    try { this.clientes.set((await this.datos.obtener<Cliente[]>('/api/clientes', 'clientes')).datos); } catch { }
  }

  linea(c: Cliente) { return [c.poblacion, c.cif, c.contacto].filter(Boolean).join(', ') || 'Sin datos de contacto'; }

  abrir(c?: Cliente) {
    this.ficha.set(null);
    this.error.set(''); this.duplicado.set(false);
    this.form.set(c ? { ...c } : { nombre: '', tarifa_servicio: 0, tarifa_km: 0, tarifa_hora: 0, dias_pago: 30, activo: true });
  }

  async guardar() {
    const f = this.form()!; this.error.set('');
    const vacio = (x: unknown) => (x === '' || x === undefined ? null : x);
    const body = {
      nombre: f.nombre, cif: vacio(f.cif), direccion: vacio(f.direccion), poblacion: vacio(f.poblacion), cp: vacio(f.cp),
      telefono: vacio(f.telefono), email: vacio(f.email), contacto: vacio(f.contacto), notas: vacio(f.notas),
      tarifa_servicio: f.tarifa_servicio ?? 0, tarifa_km: f.tarifa_km ?? 0, tarifa_hora: f.tarifa_hora ?? 0, dias_pago: f.dias_pago ?? 30,
      activo: f.activo ?? true,
    };
    try {
      if (f.id) await firstValueFrom(this.http.put(`/api/clientes/${f.id}`, body));
      else await firstValueFrom(this.http.post(`/api/clientes${this.duplicado() ? '?forzar=true' : ''}`, body));
      this.form.set(null); this.cargar();
    } catch (e: any) {
      if (e?.status === 409 && !f.id) this.duplicado.set(true);
      this.error.set(textoError(e));
    }
  }
}
