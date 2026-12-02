import { Injectable } from '@angular/core';
import { IDBPDatabase, openDB } from 'idb';

export interface Envio {
  id: string;                 // id del registro (generado en el móvil): el servidor no lo duplica si llega dos veces
  usuario: string;            // quién lo registró: solo se envía con su sesión
  metodo: 'POST' | 'PUT' | 'PATCH';
  url: string;
  cuerpo: unknown;
  descripcion: string;
  creado: number;
  intentos: number;
}

export interface Rechazo extends Envio {
  error: string;
  rechazado: number;
}

/** IndexedDB del móvil: cola de envíos pendientes y copia de los datos para trabajar sin cobertura. */
@Injectable({ providedIn: 'root' })
export class AlmacenService {
  private db: Promise<IDBPDatabase>;

  constructor() {
    this.db = openDB('gruasaro', 1, {
      upgrade(db) {
        db.createObjectStore('cola', { keyPath: 'id' }).createIndex('creado', 'creado');
        db.createObjectStore('rechazos', { keyPath: 'id' });
        db.createObjectStore('cache');
      },
    });
  }

  async encolar(e: Envio) { await (await this.db).put('cola', e); }
  async cola(): Promise<Envio[]> { return (await this.db).getAllFromIndex('cola', 'creado'); }
  async quitar(id: string) { await (await this.db).delete('cola', id); }
  async actualizar(e: Envio) { await (await this.db).put('cola', e); }

  async rechazar(r: Rechazo) { await (await this.db).put('rechazos', r); }
  async rechazos(): Promise<Rechazo[]> { return (await this.db).getAll('rechazos'); }
  async descartarRechazo(id: string) { await (await this.db).delete('rechazos', id); }

  async guardar<T>(clave: string, valor: T) { await (await this.db).put('cache', valor, clave); }
  async leer<T>(clave: string): Promise<T | undefined> { return (await this.db).get('cache', clave); }

  /** Al cerrar sesión se borra todo lo guardado en el móvil, salvo lo que aún no se ha enviado. */
  async limpiarCache() { await (await this.db).clear('cache'); }
}
