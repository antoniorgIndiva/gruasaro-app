import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { textoError } from './util';

/** Descarga de PDF e imágenes protegidos (llevan el token, así que no sirven enlaces directos). */
@Injectable({ providedIn: 'root' })
export class ArchivosService {
  private http = inject(HttpClient);

  async blob(url: string): Promise<Blob> { return firstValueFrom(this.http.get(url, { responseType: 'blob' })); }

  async urlImagen(url: string): Promise<string | null> {
    try { return URL.createObjectURL(await this.blob(url)); } catch { return null; }
  }

  async descargar(url: string, nombre: string) {
    try {
      const b = await this.blob(url);
      const u = URL.createObjectURL(b); const a = document.createElement('a');
      a.href = u; a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    } catch (e) { alert(textoError(e)); }
  }

  /** En el móvil abre el menú de compartir (WhatsApp, correo...) con el PDF adjunto; si no, lo descarga. */
  async compartir(url: string, nombre: string, titulo: string) {
    try {
      const b = await this.blob(url);
      const f = new File([b], nombre, { type: b.type || 'application/pdf' });
      if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: titulo }); return; }
      const u = URL.createObjectURL(b); const a = document.createElement('a');
      a.href = u; a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    } catch (e: any) { if (e?.name !== 'AbortError') alert(textoError(e)); }
  }
}
