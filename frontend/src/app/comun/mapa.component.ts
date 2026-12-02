import { Component, ElementRef, OnDestroy, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';

export interface PuntoMapa { id: string; etiqueta: string; lat: number; lon: number; color: string; titulo: string; }

/** Mapa con la ortofoto del PNOA (IGN), gratuita y de buena resolución en toda España. */
@Component({
  selector: 'app-mapa',
  template: `<div #m class="mapa" role="application" aria-label="Mapa de los camiones"></div>`,
})
export class MapaComponent implements OnDestroy {
  puntos = input<PuntoMapa[]>([]);
  seleccionado = input<string | null>(null);
  elegir = output<string>();
  private el = viewChild.required<ElementRef<HTMLDivElement>>('m');
  private mapa?: L.Map;
  private capa = L.layerGroup();
  private encuadrado = false;

  constructor() {
    effect(() => {
      const pts = this.puntos(), sel = this.seleccionado();
      if (!this.mapa) this.crear();
      this.capa.clearLayers();
      for (const p of pts) {
        const icono = L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17],
          html: `<div class="marca-camion${p.id === sel ? ' sel' : ''}" style="background:${p.color}">${p.etiqueta}</div>` });
        L.marker([p.lat, p.lon], { icon: icono, title: p.titulo, keyboard: true }).on('click', () => this.elegir.emit(p.id)).addTo(this.capa);
      }
      if (pts.length && !this.encuadrado) { this.encuadrar(); this.encuadrado = true; }
      const s = pts.find(p => p.id === sel);
      if (s) this.mapa!.panTo([s.lat, s.lon]);
    });
  }

  private crear() {
    this.mapa = L.map(this.el().nativeElement, { center: [38.99, -1.86], zoom: 9, attributionControl: true });
    L.tileLayer('https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&format=image/jpeg&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
      { maxZoom: 19, attribution: 'PNOA © Instituto Geográfico Nacional' }).addTo(this.mapa);
    L.tileLayer('https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&format=image/png&layer=IGNBaseOrto&style=default&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}',
      { maxZoom: 19, opacity: 0.9 }).addTo(this.mapa);
    this.capa.addTo(this.mapa);
  }

  encuadrar() {
    const pts = this.puntos(); if (!this.mapa || !pts.length) return;
    this.mapa.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lon] as [number, number])).pad(0.3), { maxZoom: 13 });
  }

  ngOnDestroy() { this.mapa?.remove(); }
}
