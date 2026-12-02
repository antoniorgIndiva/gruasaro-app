import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DatosService } from './datos.service';
import { MaestrosService } from './maestros.service';
import { Albaran, Porte } from './modelos';
import { SincroService } from './sincro.service';
import { diaLocal } from './util';

/** Portes y albaranes, mezclando lo del servidor con lo que aún está en el móvil sin enviar. */
@Injectable({ providedIn: 'root' })
export class ServiciosService {
  private datos = inject(DatosService);
  private sincro = inject(SincroService);
  private m = inject(MaestrosService);
  private http = inject(HttpClient);

  async portes(desde: string, hasta: string): Promise<{ portes: Porte[]; copia: boolean }> {
    let portes: Porte[] = [], copia = false;
    try { const r = await this.datos.obtener<Porte[]>(`/api/portes?desde=${desde}&hasta=${hasta}`, `portes:${desde}:${hasta}`); portes = r.datos; copia = r.copia; }
    catch { /* sin datos */ }
    const cola = await this.sincro.pendientesDe('/api/');
    for (const e of cola) {
      const emp = e.url.match(/^\/api\/portes\/([^/]+)\/empezar$/);
      if (emp) portes = portes.map(p => p.id === emp[1] && p.estado === 'pendiente' ? { ...p, estado: 'encurso', inicio: new Date(e.creado).toISOString() } : p);
      if (e.url === '/api/albaranes') {
        const pid = (e.cuerpo as any).porte_id;
        if (pid) portes = portes.map(p => p.id === pid ? { ...p, estado: 'hecho', albaran_id: e.id } : p);
      }
    }
    return { portes, copia };
  }

  empezar(p: Porte) {
    return this.sincro.registrar({ id: `${p.id}:empezar`, metodo: 'POST', url: `/api/portes/${p.id}/empezar`, cuerpo: {}, descripcion: 'Empezar porte' });
  }

  async albaranes(query: string, clave: string): Promise<{ albaranes: Albaran[]; copia: boolean }> {
    let lista: Albaran[] = [], copia = false;
    try { const r = await this.datos.obtener<Albaran[]>(`/api/albaranes?${query}`, clave); lista = r.datos; copia = r.copia; }
    catch { /* sin datos */ }
    const pendientes = (await this.sincro.pendientesDe('/api/albaranes')).map(e => {
      const c = e.cuerpo as any;
      return {
        ...c, numero: null, fecha: c.fecha ?? diaLocal(new Date(c.creado_en)), conductor_id: c.conductor_id ?? e.usuario,
        importe: c.importe ?? this.m.tarifa(c.cliente_id, c.km, c.horas_espera), importe_manual: !!c.importe,
        con_firma: !!c.firma, num_fotos: c.fotos?.length ?? 0, factura_id: null, pendiente: true,
      } as Albaran;
    }).filter(a => !lista.some(x => x.id === a.id));
    return { albaranes: [...pendientes, ...lista], copia };
  }

  guardarPorte(p: Partial<Porte> & { emitir_deca?: boolean }, id?: string) {
    return firstValueFrom(id ? this.http.put<Porte>(`/api/portes/${id}`, p) : this.http.post<Porte>('/api/portes', p));
  }

  /** Da de alta en la flota los camiones de Cartrack que aún no están. */
  importarCartrack() {
    return firstValueFrom(this.http.post<{ creados: { id: string; nombre: string; matricula: string }[]; actualizados?: { id: string; nombre: string; matricula: string }[] }>('/api/cartrack/importar', {}));
  }
}
