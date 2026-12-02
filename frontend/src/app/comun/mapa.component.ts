import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, effect, inject, input, output, signal, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { firstValueFrom } from 'rxjs';

export interface PuntoMapa {
  id: string; lat: number; lon: number; color: string; titulo: string;
  nombre: string;            // texto de la etiqueta (p. ej. «Camión 1»)
  detalle?: string;          // segunda línea opcional (p. ej. «68 km/h»)
  etiqueta?: string;         // compatibilidad: número corto
}

type ConfigMapa = { proveedor: 'google'; clave: string; sesion: string } | { proveedor: 'pnoa' };

const CAMION = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 16.5V7h11v9.5"/><path d="M13.5 10h4l3 3.5v3h-1.5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/><path d="M8.8 17.5h6.4M2.5 16.5h2.7"/></svg>';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/**
 * Mapa de los camiones. Fondo: satélite de Google (si el servidor tiene clave de la Map Tiles API)
 * o, si no, la ortofoto del PNOA del IGN. Sin controles de Leaflet: se mueve y amplía con el dedo o la rueda.
 */
@Component({
  selector: 'app-mapa',
  template: `<div class="mapa-caja"><div #m class="mapa" role="application" aria-label="Mapa de los camiones"></div>
    <div class="mapa-fuente">{{ fuente() }}</div></div>`,
})
export class MapaComponent implements OnDestroy {
  private http = inject(HttpClient);
  puntos = input<PuntoMapa[]>([]);
  seleccionado = input<string | null>(null);
  elegir = output<string>();
  fuente = signal('');
  private el = viewChild.required<ElementRef<HTMLDivElement>>('m');
  private mapa?: L.Map;
  private capa = L.layerGroup();
  private encuadrado = false;
  private google?: { clave: string; sesion: string };
  private tCopy?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const pts = this.puntos(), sel = this.seleccionado();
      if (!this.mapa) this.crear();
      this.capa.clearLayers();
      // El seleccionado se pinta el último para que quede encima
      for (const p of [...pts].sort((a, b) => +(a.id === sel) - +(b.id === sel))) {
        const icono = L.divIcon({
          className: 'mc-icono', iconSize: [0, 0], iconAnchor: [0, 0],
          html: `<div class="mc${p.id === sel ? ' sel' : ''}"><span class="mc-ico" style="background:${p.color}">${CAMION}</span>` +
                `<span class="mc-txt"><b>${esc(p.nombre)}</b>${p.detalle ? `<small>${esc(p.detalle)}</small>` : ''}</span></div>`,
        });
        L.marker([p.lat, p.lon], { icon: icono, title: p.titulo, keyboard: true, riseOnHover: true,
          zIndexOffset: p.id === sel ? 1000 : 0 }).on('click', () => this.elegir.emit(p.id)).addTo(this.capa);
      }
      if (pts.length && !this.encuadrado) { this.encuadrar(); this.encuadrado = true; }
      const s = pts.find(p => p.id === sel);
      if (s) this.mapa!.panTo([s.lat, s.lon]);
    });
  }

  private crear() {
    this.mapa = L.map(this.el().nativeElement, { center: [38.99, -1.86], zoom: 9, zoomControl: false, attributionControl: false });
    this.capa.addTo(this.mapa);
    this.ponerFondo();
  }

  private async ponerFondo() {
    let cfg: ConfigMapa = { proveedor: 'pnoa' };
    try { cfg = await firstValueFrom(this.http.get<ConfigMapa>('/api/mapa/config')); } catch { /* sin conexión: PNOA */ }
    if (!this.mapa) return;
    if (cfg.proveedor === 'google') {
      this.google = { clave: cfg.clave, sesion: cfg.sesion };
      L.tileLayer(`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${cfg.sesion}&key=${cfg.clave}`,
        { maxZoom: 21, tileSize: 256 }).addTo(this.mapa);
      this.fuente.set('Google Maps');
      this.mapa.on('moveend', () => { clearTimeout(this.tCopy); this.tCopy = setTimeout(() => this.copyright(), 500); });
      this.copyright();
    } else {
      L.tileLayer('https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&format=image/jpeg&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
        { maxZoom: 19 }).addTo(this.mapa);
      L.tileLayer('https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&format=image/png&layer=IGNBaseOrto&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
        { maxZoom: 19, opacity: 0.9 }).addTo(this.mapa);
      this.fuente.set('PNOA © IGN');
    }
  }

  /** Google exige mostrar el copyright de las imágenes de la zona visible. */
  private async copyright() {
    if (!this.mapa || !this.google) return;
    const b = this.mapa.getBounds(), z = Math.round(this.mapa.getZoom());
    const url = `https://tile.googleapis.com/tile/v1/viewport?session=${this.google.sesion}&key=${this.google.clave}` +
      `&zoom=${z}&north=${b.getNorth()}&south=${b.getSouth()}&east=${b.getEast()}&west=${b.getWest()}`;
    try {
      const r = await fetch(url); const d = await r.json();
      this.fuente.set(`Google Maps${d.copyright ? ' · ' + d.copyright : ''}`);
    } catch { /* se queda el último */ }
  }

  encuadrar() {
    const pts = this.puntos(); if (!this.mapa || !pts.length) return;
    this.mapa.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lon] as [number, number])).pad(0.25), { maxZoom: 14 });
  }

  ngOnDestroy() { clearTimeout(this.tCopy); this.mapa?.remove(); }
}
