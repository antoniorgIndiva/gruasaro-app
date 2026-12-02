import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AlmacenService } from './almacen.service';

/** Lecturas que funcionan sin cobertura: pide al servidor y, si no responde, usa la última copia guardada. */
@Injectable({ providedIn: 'root' })
export class DatosService {
  private http = inject(HttpClient);
  private almacen = inject(AlmacenService);

  async obtener<T>(url: string, clave = url): Promise<{ datos: T; copia: boolean }> {
    try {
      const datos = await firstValueFrom(this.http.get<T>(url));
      await this.almacen.guardar(clave, datos);
      return { datos, copia: false };
    } catch (e: any) {
      const guardado = await this.almacen.leer<T>(clave);
      if (guardado !== undefined && (e?.status === 0 || e?.status >= 500)) return { datos: guardado, copia: true };
      throw e;
    }
  }

  leerCopia<T>(clave: string) { return this.almacen.leer<T>(clave); }
  guardarCopia<T>(clave: string, v: T) { return this.almacen.guardar(clave, v); }
}
