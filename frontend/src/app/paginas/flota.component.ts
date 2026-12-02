import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ServiciosService } from '../core/servicios.service';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { Vehiculo } from '../core/modelos';
import { diasHasta, fechaCorta, textoError } from '../core/util';

const TIPOS = ['Cabeza tractora', 'Góndola o semirremolque', 'Camión grúa', 'Camión portamaquinaria', 'Furgoneta', 'Otro'];

@Component({
  selector: 'app-flota',
  imports: [FormsModule],
  template: `
  <div class="fila entre"><h1 class="titulo">Flota</h1>
    @if (auth.gestion()) { <div class="fila"><button class="btn" (click)="importar()" [disabled]="importando()">{{ importando() ? 'Leyendo Cartrack…' : 'Traer de Cartrack' }}</button>
      <button class="btn primario" (click)="abrir()">Añadir</button></div> }</div>
  <div class="rejilla">
  @for (v of vehiculos(); track v.id) {
    <section class="tarjeta" [class.apagado]="!v.activo">
      <div class="fila entre">
        <div><div class="ruta">{{ v.nombre }}</div><div class="nota">{{ detalle(v) }}</div>
          @if (v.marca || v.modelo) { <div class="nota">{{ [v.marca, v.modelo].join(' ').trim() }}{{ v.anio ? ' (' + v.anio + ')' : '' }}{{ v.color ? ', ' + v.color.toLowerCase() : '' }}</div> }</div>
        @if (auth.gestion()) { <button class="enlace" (click)="abrir(v)">Editar</button> }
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

  @if (form(); as f) {
    <div class="hoja-fondo">
      <form class="hoja" (ngSubmit)="guardar()">
        <div class="hoja-cab"><h2>{{ f.id ? 'Editar vehículo' : 'Nuevo vehículo' }}</h2><button type="button" class="x" (click)="form.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Nombre</span><input name="n" [(ngModel)]="f.nombre" required placeholder="Normalmente, la matrícula"></label>
        <div class="dos">
          <label class="campo"><span>Matrícula</span><input name="m" [(ngModel)]="f.matricula"></label>
          <label class="campo"><span>Tipo</span><select name="t" [(ngModel)]="f.tipo">@for (t of tipos; track t) { <option [value]="t">{{ t }}</option> }</select></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Marca</span><input name="ma" [(ngModel)]="f.marca"></label>
          <label class="campo"><span>Modelo</span><input name="mo" [(ngModel)]="f.modelo"></label>
        </div>
        <div class="dos">
          <label class="campo"><span>Año</span><input name="an" type="number" min="1950" max="2100" [(ngModel)]="f.anio"></label>
          <label class="campo"><span>Color</span><input name="co" [(ngModel)]="f.color"></label>
        </div>
        <label class="campo"><span>Número de bastidor</span><input name="ba" [(ngModel)]="f.bastidor"></label>
        <label class="campo"><span>Próxima ITV</span><input name="i" type="date" [(ngModel)]="f.itv"></label>
        <div class="dos">
          <label class="campo"><span>Vence el seguro</span><input name="s" type="date" [(ngModel)]="f.seguro"></label>
          <label class="campo"><span>Revisión tacógrafo</span><input name="ta" type="date" [(ngModel)]="f.tacografo"></label>
        </div>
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
  detalle(v: Vehiculo) { return [v.matricula, v.tipo, v.activo ? '' : 'de baja'].filter(Boolean).join(', '); }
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
  tipos = TIPOS;
  docs = [['itv', 'ITV'], ['seguro', 'Seguro'], ['tacografo', 'Tacógrafo']] as const;
  vehiculos = signal<Vehiculo[]>([]);
  form = signal<(Partial<Vehiculo> & { activo: boolean }) | null>(null);
  error = signal('');

  constructor() { this.cargar(); }

  async cargar() {
    try { this.vehiculos.set((await this.datos.obtener<Vehiculo[]>('/api/vehiculos', 'vehiculos')).datos); } catch { }
  }

  clase(f: string | null) { const d = diasHasta(f); return d == null ? '' : d < 0 ? 'malo' : d <= 30 ? 'aviso-p' : 'ok'; }
  texto(f: string | null) { const d = diasHasta(f); return d == null ? 'Sin fecha' : d < 0 ? 'Caducado' : d <= 30 ? `${d} días` : fechaCorta(f); }

  abrir(v?: Vehiculo) {
    this.error.set('');
    this.form.set(v ? { ...v } : { nombre: '', matricula: '', tipo: 'Camión portamaquinaria', itv: null, seguro: null, tacografo: null, notas: '', activo: true });
  }

  async guardar() {
    const f = this.form()!; this.error.set('');
    const body = { nombre: f.nombre, matricula: f.matricula || null, tipo: f.tipo || null, itv: f.itv || null, seguro: f.seguro || null,
      tacografo: f.tacografo || null, notas: f.notas || null, activo: f.activo,
      marca: f.marca || null, modelo: f.modelo || null, anio: f.anio || null, color: f.color || null, bastidor: f.bastidor || null };
    try {
      if (f.id) await firstValueFrom(this.http.put(`/api/vehiculos/${f.id}`, body));
      else await firstValueFrom(this.http.post('/api/vehiculos', body));
      this.form.set(null); this.cargar();
    } catch (e) { this.error.set(textoError(e)); }
  }
}
