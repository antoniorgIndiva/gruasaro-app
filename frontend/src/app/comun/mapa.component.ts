import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, effect, inject, input, output, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { firstValueFrom } from 'rxjs';

export interface PuntoMapa {
  id: string; lat: number; lon: number; color: string; titulo: string;
  nombre: string;            // texto de la etiqueta (la matrícula)
  detalle?: string;          // segunda línea opcional (p. ej. «68 km/h, Daniel»)
}

/** Línea del recorrido (un color por tramo) y marcas de parada sobre ella. */
export interface TrazoMapa { color: string; pts: [number, number][]; }
export interface ParadaMapa { id: string; lat: number; lon: number; texto: string; titulo: string; tipo: 'inicio' | 'fin' | 'parada' | 'albaran' | 'corta'; }

type ConfigMapa = { proveedor: 'google'; clave: string } | { proveedor: 'pnoa' };

const CAMION = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 16.5V7h11v9.5"/><path d="M13.5 10h4l3 3.5v3h-1.5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/><path d="M8.8 17.5h6.4M2.5 16.5h2.7"/></svg>';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const htmlMarca = (p: PuntoMapa, sel: boolean) =>
  `<div class="mc${sel ? ' sel' : ''}" title="${esc(p.titulo)}"><span class="mc-ico" style="background:${p.color}">${CAMION}</span>` +
  `<span class="mc-txt"><b>${esc(p.nombre)}</b>${p.detalle ? `<small>${esc(p.detalle)}</small>` : ''}</span></div>`;

const htmlParada = (p: ParadaMapa, sel: boolean) =>
  `<div class="mp mp-${p.tipo}${sel ? ' sel' : ''}" title="${esc(p.titulo)}"><span>${esc(p.texto)}</span></div>`;

declare const google: any;
let cargaGoogle: Promise<void> | null = null;
function cargarGoogle(clave: string): Promise<void> {
  if (cargaGoogle) return cargaGoogle;
  cargaGoogle = new Promise((ok, mal) => {
    (window as any).__gruasMapa = () => ok();
    (window as any).gm_authFailure = () => window.dispatchEvent(new Event('gm-fallo'));
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(clave)}&language=es&region=ES&loading=async&callback=__gruasMapa`;
    s.async = true; s.onerror = () => { cargaGoogle = null; mal(new Error('Google Maps no carga')); };
    document.head.appendChild(s);
  });
  return cargaGoogle;
}

/**
 * Mapa de los camiones. Con clave de Google en el servidor: satélite con nombres de Google (Maps JavaScript API).
 * Sin clave, sin conexión o si Google la rechaza: ortofoto del PNOA (IGN) con Leaflet. Sin botones: rueda o dedos.
 */
@Component({
  selector: 'app-mapa',
  template: `<div class="mapa-caja"><div #m class="mapa" role="application" aria-label="Mapa de los camiones"></div>
    @if (fuente()) { <div class="mapa-fuente">{{ fuente() }}</div> }</div>`,
})
export class MapaComponent implements OnDestroy {
  private http = inject(HttpClient);
  puntos = input<PuntoMapa[]>([]);
  trazos = input<TrazoMapa[]>([]);
  paradas = input<ParadaMapa[]>([]);
  seleccionado = input<string | null>(null);
  elegir = output<string>();
  fuente = signal('');
  private el = viewChild.required<ElementRef<HTMLDivElement>>('m');
  private motor: 'google' | 'leaflet' | null = null;
  private iniciando = false;
  private encuadrado = false;
  private claveTrazo = '';
  // Leaflet
  private lmapa?: L.Map; private capa = L.layerGroup();
  // Google
  private gmapa: any; private gmarcas: any[] = []; private glineas: any[] = [];
  private lineas = L.layerGroup();
  private alFallar = () => this.aLeaflet();

  constructor() {
    effect(() => { const pts = this.puntos(), sel = this.seleccionado(); this.trazos(); this.paradas(); if (!this.motor) this.iniciar(); else this.pintar(pts, sel); });
    window.addEventListener('gm-fallo', this.alFallar);
  }

  private async iniciar() {
    if (this.iniciando) return; this.iniciando = true;
    let cfg: ConfigMapa = { proveedor: 'pnoa' };
    try { cfg = await firstValueFrom(this.http.get<ConfigMapa>('/api/mapa/config')); } catch { /* sin conexión */ }
    if (cfg.proveedor === 'google') {
      try { await cargarGoogle(cfg.clave); this.aGoogle(); return; } catch { /* PNOA */ }
    }
    this.aLeaflet();
  }

  private aGoogle() {
    this.gmapa = new google.maps.Map(this.el().nativeElement, {
      center: { lat: 38.99, lng: -1.86 }, zoom: 9, mapTypeId: 'hybrid', disableDefaultUI: true, clickableIcons: false,
      gestureHandling: 'greedy', keyboardShortcuts: false, tilt: 0,
    });
    this.motor = 'google'; this.fuente.set('');
    this.pintar(this.puntos(), this.seleccionado());
  }

  private aLeaflet() {
    if (this.motor === 'leaflet') return;
    this.limpiarGoogle(); this.gmapa = null;
    const el = this.el().nativeElement; el.innerHTML = '';
    this.lmapa = L.map(el, { center: [38.99, -1.86], zoom: 9, zoomControl: false, attributionControl: false });
    L.tileLayer('https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&format=image/jpeg&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
      { maxZoom: 19 }).addTo(this.lmapa);
    L.tileLayer('https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&format=image/png&layer=IGNBaseOrto&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
      { maxZoom: 19, opacity: 0.9 }).addTo(this.lmapa);
    this.lineas.addTo(this.lmapa);
    this.capa.addTo(this.lmapa);
    this.motor = 'leaflet'; this.fuente.set('PNOA © IGN'); this.encuadrado = false;
    this.pintar(this.puntos(), this.seleccionado());
  }

  private pintar(pts: PuntoMapa[], sel: string | null) {
    const orden = [...pts].sort((a, b) => +(a.id === sel) - +(b.id === sel));   // el seleccionado, encima
    const tz = this.trazos(), pas = this.paradas();
    const clave = tz.length ? `${tz.length}:${tz[0].pts[0]}:${tz[tz.length - 1].pts.at(-1)}` : '';
    if (clave !== this.claveTrazo) { this.claveTrazo = clave; if (clave) this.encuadrado = false; }   // otro recorrido: se encuadra de nuevo
    if (this.motor === 'google') {
      this.limpiarGoogle();
      for (const t of tz) {
        this.glineas.push(new google.maps.Polyline({ map: this.gmapa, path: t.pts.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: '#0B1240', strokeOpacity: .55, strokeWeight: 8, clickable: false }));
        this.glineas.push(new google.maps.Polyline({ map: this.gmapa, path: t.pts.map(([lat, lng]) => ({ lat, lng })),
          strokeColor: t.color, strokeOpacity: 1, strokeWeight: 5, clickable: false }));
      }
      for (const p of pas) this.gmarcas.push(this.overlayGoogle(p.lat, p.lon, htmlParada(p, p.id === sel), p.id === sel ? 9 : 2, p.id));
      for (const p of orden) this.gmarcas.push(this.marcaGoogle(p, p.id === sel));
    } else if (this.motor === 'leaflet') {
      this.capa.clearLayers(); this.lineas.clearLayers();
      for (const t of tz) {
        L.polyline(t.pts, { color: '#0B1240', opacity: .55, weight: 8, interactive: false }).addTo(this.lineas);
        L.polyline(t.pts, { color: t.color, weight: 5, interactive: false }).addTo(this.lineas);
      }
      for (const p of pas) {
        const icono = L.divIcon({ className: 'mc-icono', iconSize: [0, 0], iconAnchor: [0, 0], html: htmlParada(p, p.id === sel) });
        L.marker([p.lat, p.lon], { icon: icono, zIndexOffset: p.id === sel ? 900 : 0 }).on('click', () => this.elegir.emit(p.id)).addTo(this.capa);
      }
      for (const p of orden) {
        const icono = L.divIcon({ className: 'mc-icono', iconSize: [0, 0], iconAnchor: [0, 0], html: htmlMarca(p, p.id === sel) });
        L.marker([p.lat, p.lon], { icon: icono, keyboard: true, zIndexOffset: p.id === sel ? 1000 : 0 })
          .on('click', () => this.elegir.emit(p.id)).addTo(this.capa);
      }
    }
    if ((pts.length || tz.length) && !this.encuadrado) { this.encuadrar(); this.encuadrado = true; }
    const s = pts.find(p => p.id === sel) ?? pas.find(p => p.id === sel);
    if (s) { if (this.gmapa) this.gmapa.panTo({ lat: s.lat, lng: s.lon }); else this.lmapa?.panTo([s.lat, s.lon]); }
  }

  /** Marcador HTML propio sobre Google (sin Map ID): una capa OverlayView por camión. */
  private marcaGoogle(p: PuntoMapa, sel: boolean) { return this.overlayGoogle(p.lat, p.lon, htmlMarca(p, sel), sel ? 10 : 1, p.id); }

  private overlayGoogle(lat: number, lon: number, html: string, z: number, id: string) {
    const ov = new google.maps.OverlayView();
    const div = document.createElement('div');
    div.className = 'mc-icono'; div.style.position = 'absolute'; div.style.zIndex = String(z);
    div.innerHTML = html;
    div.addEventListener('click', ev => { ev.stopPropagation(); this.elegir.emit(id); });
    ov.onAdd = () => { ov.getPanes().overlayMouseTarget.appendChild(div); };
    ov.draw = () => {
      const pt = ov.getProjection().fromLatLngToDivPixel(new google.maps.LatLng(lat, lon));
      if (pt) { div.style.left = pt.x + 'px'; div.style.top = pt.y + 'px'; }
    };
    ov.onRemove = () => div.remove();
    ov.setMap(this.gmapa);
    return ov;
  }

  private limpiarGoogle() { for (const m of [...this.gmarcas, ...this.glineas]) m.setMap(null); this.gmarcas = []; this.glineas = []; }

  /** Vuelve a encuadrar en la próxima pintada (al cambiar de día o de camión). */
  reencuadrar() { this.encuadrado = false; }

  encuadrar() {
    const pts = [...this.puntos().map(p => ({ lat: p.lat, lon: p.lon })), ...this.trazos().flatMap(t => t.pts.map(([lat, lon]) => ({ lat, lon })))];
    if (!pts.length) return;
    if (this.gmapa) {
      if (pts.length === 1) { this.gmapa.setCenter({ lat: pts[0].lat, lng: pts[0].lon }); this.gmapa.setZoom(14); return; }
      const b = new google.maps.LatLngBounds(); for (const p of pts) b.extend({ lat: p.lat, lng: p.lon });
      this.gmapa.fitBounds(b, 70);
    } else if (this.lmapa) {
      this.lmapa.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lon] as [number, number])).pad(0.25), { maxZoom: 14 });
    }
  }

  ngOnDestroy() { window.removeEventListener('gm-fallo', this.alFallar); this.limpiarGoogle(); this.lmapa?.remove(); }
}
