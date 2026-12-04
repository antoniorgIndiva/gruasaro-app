import { Component, ElementRef, HostListener, OnDestroy, computed, forwardRef, input, output, signal, viewChild } from '@angular/core';
import { AbstractControl, ControlValueAccessor, NG_VALIDATORS, NG_VALUE_ACCESSOR, ValidationErrors, Validator } from '@angular/forms';

export interface Opcion { valor: string; texto: string; detalle?: string | null; }

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Selector propio en lugar del <select> del navegador.
 * - En ordenador abre una lista bajo el campo; en el móvil, una hoja desde abajo con opciones grandes.
 * - Con muchas opciones muestra un buscador (sin importar tildes ni mayúsculas).
 * - Teclado: flechas, Intro, Esc y escribir para buscar.
 * Funciona con [(ngModel)] y valida «requerido» como un select normal.
 */
@Component({
  selector: 'app-desplegable',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DesplegableComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => DesplegableComponent), multi: true },
  ],
  host: { '[class.abierto]': 'abierto()', '[class.chip-sel]': 'estilo() === "chip"' },
  template: `
    <button #boton type="button" class="desp-boton" [class.vacio]="!actual()" [class.chip]="estilo() === 'chip'" [disabled]="deshabilitado()"
      role="combobox" aria-haspopup="listbox" [attr.aria-expanded]="abierto()" [attr.aria-label]="etiqueta() || null"
      (click)="alternar()" (keydown)="teclaBoton($event)">
      <span class="desp-valor">
        @if (actual(); as a) { <span>{{ a.texto }}</span>@if (a.detalle && estilo() !== 'chip') { <small>{{ a.detalle }}</small> } }
        @else { <span>{{ vacio() || 'Elige una opción' }}</span> }
      </span>
      <svg class="desp-flecha" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>

    @if (abierto()) {
      @if (movil()) { <div class="desp-fondo" (click)="$event.preventDefault(); cerrar()"></div> }
      <div class="desp-panel" [class.hoja-movil]="movil()" [style.top.px]="pos().top" [style.bottom.px]="pos().bottom" [style.left.px]="pos().left"
        [style.width.px]="pos().width" [style.max-height.px]="pos().alto" (click)="$event.preventDefault()" (keydown)="teclaPanel($event)">
        @if (movil()) { <div class="desp-cab"><b>{{ etiqueta() || 'Elige' }}</b><button type="button" class="x" (click)="cerrar()" aria-label="Cerrar">✕</button></div> }
        @if (conBuscador()) {
          <div class="desp-buscar">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
            <input #buscador type="search" placeholder="Buscar…" autocomplete="off" [value]="filtro()" (input)="buscar($any($event.target).value)" aria-label="Buscar">
          </div>
        }
        <ul class="desp-lista" role="listbox" #lista>
          @for (o of visibles(); track o.valor; let i = $index) {
            <li role="option" [attr.aria-selected]="o.valor === valor()" [class.activo]="i === indice()" [class.sel]="o.valor === valor()" [class.nada]="o.valor === ''"
              (click)="elegir(o)" (mousemove)="indice.set(i)">
              <span class="desp-txt"><span>{{ o.texto }}</span>@if (o.detalle) { <small>{{ o.detalle }}</small> }</span>
              @if (o.valor === valor()) { <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg> }
            </li>
          } @empty { <li class="desp-sin">Nada coincide con «{{ filtro() }}»</li> }
        </ul>
        @if (accion()) { <button type="button" class="desp-accion" (click)="hacerAccion()">{{ accion() }}</button> }
      </div>
    }`,
})
export class DesplegableComponent implements ControlValueAccessor, Validator, OnDestroy {
  opciones = input<Opcion[]>([]);
  /** Texto de la opción vacía («Ninguno», «Sin indicar»…). Si no se da, no hay opción vacía. */
  vacio = input<string>('');
  etiqueta = input<string>('');
  requerido = input(false);
  /** Texto de un botón al pie de la lista (por ejemplo «＋ Nuevo cliente…»). */
  accion = input<string>('');
  estilo = input<'campo' | 'chip'>('campo');
  accionPulsada = output<void>();

  private boton = viewChild<ElementRef<HTMLButtonElement>>('boton');
  private buscador = viewChild<ElementRef<HTMLInputElement>>('buscador');
  private lista = viewChild<ElementRef<HTMLElement>>('lista');

  valor = signal('');
  abierto = signal(false);
  filtro = signal('');
  indice = signal(0);
  deshabilitado = signal(false);
  movil = signal(false);
  pos = signal<{ top: number | null; bottom: number | null; left: number | null; width: number | null; alto: number | null }>({ top: null, bottom: null, left: null, width: null, alto: null });

  private alCambiar: (v: string) => void = () => {};
  private alTocar: () => void = () => {};
  private alValidar: () => void = () => {};

  /** En los obligatorios el texto vacío solo sirve de indicación: no se puede elegir. */
  todas = computed<Opcion[]>(() => this.vacio() && !this.requerido() ? [{ valor: '', texto: this.vacio() }, ...this.opciones()] : this.opciones());
  actual = computed(() => { const v = this.valor(); return v ? this.opciones().find(o => o.valor === v) ?? null : null; });
  conBuscador = computed(() => this.opciones().length > 7);
  visibles = computed(() => {
    const f = sinTildes(this.filtro().trim());
    if (!f) return this.todas();
    return this.opciones().filter(o => sinTildes(`${o.texto} ${o.detalle ?? ''}`).includes(f));
  });

  constructor(private el: ElementRef<HTMLElement>) {}
  ngOnDestroy() { document.body.classList.remove('desp-sin-scroll'); }

  // ControlValueAccessor
  writeValue(v: unknown) { this.valor.set(v == null ? '' : String(v)); }
  registerOnChange(fn: (v: string) => void) { this.alCambiar = fn; }
  registerOnTouched(fn: () => void) { this.alTocar = fn; }
  setDisabledState(d: boolean) { this.deshabilitado.set(d); }
  validate(_: AbstractControl): ValidationErrors | null { return this.requerido() && !this.valor() ? { required: true } : null; }
  registerOnValidatorChange(fn: () => void) { this.alValidar = fn; }

  alternar() { this.abierto() ? this.cerrar() : this.abrir(); }

  abrir(texto = '') {
    if (this.deshabilitado()) return;
    this.movil.set(window.matchMedia('(max-width: 640px)').matches);
    this.filtro.set(texto);
    const i = this.visibles().findIndex(o => o.valor === this.valor());
    this.indice.set(Math.max(0, i));
    this.colocar();
    this.abierto.set(true);
    if (this.movil()) document.body.classList.add('desp-sin-scroll');
    setTimeout(() => {
      const b = this.buscador()?.nativeElement;
      if (b && (!this.movil() || texto)) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); }
      else this.lista()?.nativeElement.querySelector<HTMLElement>('li.sel, li')?.scrollIntoView({ block: 'nearest' });
    });
  }

  cerrar(enfocar = false) {
    if (!this.abierto()) return;
    this.abierto.set(false); this.filtro.set('');
    document.body.classList.remove('desp-sin-scroll');
    this.alTocar();
    if (enfocar) this.boton()?.nativeElement.focus();
  }

  elegir(o: Opcion) {
    if (o.valor !== this.valor()) { this.valor.set(o.valor); this.alCambiar(o.valor); this.alValidar(); }
    this.cerrar(true);
  }

  hacerAccion() { this.cerrar(); this.accionPulsada.emit(); }

  buscar(t: string) { this.filtro.set(t); this.indice.set(0); }

  /** En ordenador, la lista se pinta fija bajo el campo (o encima si no cabe), para que no la recorte una hoja con scroll. */
  private colocar() {
    if (this.movil()) { this.pos.set({ top: null, bottom: 0, left: 0, width: null, alto: Math.round(window.innerHeight * 0.75) }); return; }
    const r = this.boton()!.nativeElement.getBoundingClientRect();
    const abajo = window.innerHeight - r.bottom - 12, arriba = r.top - 12;
    const ancho = Math.max(r.width, this.estilo() === 'chip' ? 240 : 0);
    const left = Math.min(r.left, window.innerWidth - ancho - 8);
    if (abajo >= 240 || abajo >= arriba) this.pos.set({ top: r.bottom + 6, bottom: null, left, width: ancho, alto: Math.min(360, abajo) });
    else this.pos.set({ top: null, bottom: window.innerHeight - r.top + 6, left, width: ancho, alto: Math.min(360, arriba) });
  }

  @HostListener('window:resize') alRedimensionar() { if (this.abierto()) this.colocar(); }
  @HostListener('window:scroll', ['$event'])
  @HostListener('document:scroll', ['$event'])
  alDesplazar(e?: Event) {
    if (!this.abierto() || this.movil()) return;
    if (e?.target instanceof Node && this.el.nativeElement.contains(e.target)) return;
    this.colocar();
  }
  @HostListener('document:pointerdown', ['$event'])
  fuera(e: PointerEvent) { if (this.abierto() && !this.el.nativeElement.contains(e.target as Node)) this.cerrar(); }

  teclaBoton(e: KeyboardEvent) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key) && !this.abierto()) { e.preventDefault(); this.abrir(); return; }
    if (!this.abierto() && !this.conBuscador() && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); this.abrir(); this.saltar(e.key); return; }
    if (this.abierto()) { this.teclaPanel(e); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && this.conBuscador()) { e.preventDefault(); this.abrir(e.key); }
  }

  private tecleado = ''; private reloj?: ReturnType<typeof setTimeout>;
  /** Sin buscador: escribir salta a la primera opción que empieza por lo tecleado. */
  private saltar(letra: string) {
    clearTimeout(this.reloj); this.reloj = setTimeout(() => this.tecleado = '', 700);
    this.tecleado += sinTildes(letra);
    const i = this.visibles().findIndex(o => o.valor && sinTildes(o.texto).startsWith(this.tecleado));
    if (i >= 0) this.mover(i);
  }

  teclaPanel(e: KeyboardEvent) {
    const n = this.visibles().length;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.cerrar(true); }
    else if (e.key === 'Tab') this.cerrar();
    else if (e.key === 'ArrowDown') { e.preventDefault(); this.mover(Math.min(n - 1, this.indice() + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.mover(Math.max(0, this.indice() - 1)); }
    else if (e.key === 'Home' && !this.conBuscador()) { e.preventDefault(); this.mover(0); }
    else if (e.key === 'End' && !this.conBuscador()) { e.preventDefault(); this.mover(n - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); const o = this.visibles()[this.indice()]; if (o) this.elegir(o); }
    else if (!this.conBuscador() && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); this.saltar(e.key); }
  }

  private mover(i: number) {
    this.indice.set(i);
    setTimeout(() => this.lista()?.nativeElement.querySelectorAll('li')[i]?.scrollIntoView({ block: 'nearest' }));
  }
}
