import { DesplegableComponent } from '../comun/desplegable.component';
import { Component, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AlbaranDetalleComponent } from '../comun/albaran-detalle.component';
import { AlbaranFormComponent } from '../comun/albaran-form.component';
import { DecaComponent } from '../comun/deca.component';
import { MapaComponent, PuntoMapa } from '../comun/mapa.component';
import { IconoComponent } from '../comun/icono.component';
import { AuthService } from '../core/auth.service';
import { DatosService } from '../core/datos.service';
import { MaestrosService } from '../core/maestros.service';
import { Albaran, CamionCartrack, EstadoServidor, Factura, Jornada, Porte, Resumen, TIPOS_SERVICIO, TipoFichaje, Usuario } from '../core/modelos';
import { ServiciosService } from '../core/servicios.service';
import { SincroService } from '../core/sincro.service';
import { TrabajoService, UltimoKm } from '../core/trabajo.service';
import { diaLocal, diasHasta, eur, fechaCorta, fechaLarga, hhmm, minutos, rutaTxt, sumarDias, textoError } from '../core/util';

interface FichaEquipo {
  u: Usuario; estado: string; etiqueta: string; texto: string; jornada: Jornada | null;
  curso: Porte[]; portes: Porte[]; albaranes: Albaran[];
}

@Component({
  selector: 'app-hoy',
  imports: [FormsModule, DesplegableComponent, RouterLink, AlbaranFormComponent, AlbaranDetalleComponent, DecaComponent, MapaComponent, IconoComponent],
  template: `
  <div class="hoy" [class.tablero]="auth.gestion()">
  <header class="hoy-cab">
    <div><p class="fecha">{{ hoy }}</p><h1 class="titulo">Hola, {{ nombre() }}</h1></div>
    @if (auth.gestion()) {
      <div class="fila hoy-act"><span class="nota">Actualizado a las {{ actualizado() }}</span>
        <button class="btn chico" (click)="cargar()" [disabled]="cargando()">{{ cargando() ? 'Actualizando…' : 'Actualizar' }}</button></div>
    }
  </header>
  @if (t.copia()) { <p class="nota">Mostrando los últimos datos guardados en este dispositivo.</p> }

  @if (auth.gestion() && !auth.encargado()) {
    <!-- Oficina: lo que importa es facturar y cobrar -->
    <div class="kpis kpis-hoy">
      <div class="kpi lead"><b>{{ eur(resumenMes()?.por_facturar?.importe ?? 0) }}</b><span>por facturar en {{ resumenMes()?.por_facturar?.albaranes ?? 0 }} portes</span></div>
      <div class="kpi"><b>{{ eur(resumenMes()?.pendiente_cobro?.importe ?? 0) }}</b><span>pendiente de cobro en {{ resumenMes()?.pendiente_cobro?.facturas ?? 0 }} facturas</span></div>
      <div class="kpi" [class.kpi-malo]="(resumenMes()?.pendiente_cobro?.vencidas ?? 0) > 0"><b>{{ eur(resumenMes()?.pendiente_cobro?.importe_vencido ?? 0) }}</b><span>vencido en {{ resumenMes()?.pendiente_cobro?.vencidas ?? 0 }} facturas</span></div>
      <div class="kpi"><b>{{ eur(suma(albaranesHoy())) }}</b><span>en {{ albaranesHoy().length }} {{ albaranesHoy().length === 1 ? 'porte hecho' : 'portes hechos' }} hoy</span></div>
    </div>
  }
  @if (auth.encargado()) {
    <div class="kpis kpis-hoy">
      <div class="kpi lead"><b>{{ kpiCamiones().valor }}</b><span>{{ kpiCamiones().texto }}</span></div>
      <div class="kpi"><b>{{ hechos(portesHoy()) }} de {{ portesActivos().length }}</b><span>portes hechos hoy{{ enCurso().length ? ', ' + enCurso().length + ' en curso' : '' }}{{ sinDeca() ? ', ' + sinDeca() + ' sin DeCA' : '' }}</span></div>
      <div class="kpi"><b>{{ eur(suma(albaranesHoy())) }}</b><span>en {{ albaranesHoy().length }} {{ albaranesHoy().length === 1 ? 'porte hecho' : 'portes hechos' }} hoy{{ sinFirma() ? ', ' + sinFirma() + ' sin firma' : '' }}</span></div>
      @if (m.fichajes()) { <div class="kpi"><b>{{ trabajando() }} de {{ plantilla() }}</b><span>personas trabajando ahora</span></div> }
      @else { <div class="kpi"><b>{{ conPortes() }} de {{ plantilla() }}</b><span>conductores con portes hoy</span></div> }
    </div>
  }

  <div class="hoy-cols">
  <div class="hoy-principal">
    @if (auth.gestion()) {
      @if (auth.encargado()) {
      <section class="panel o-mapa">
        <div class="panel-cab"><h2>Camiones ahora</h2>
          @if (puntos().length) {
            <div class="leyenda"><span><i style="background:#2A7548"></i>En marcha</span><span><i style="background:#9A5B00"></i>Motor encendido</span><span><i style="background:#566570"></i>Apagado</span></div>
            <button class="btn chico" (click)="mapa()?.encuadrar()" title="Ver todos los camiones"><app-icono nombre="enfocar" [tam]="16" /></button>
          }
        </div>
        @if (puntos().length) {
          <app-mapa [puntos]="puntos()" [seleccionado]="camionSel()" (elegir)="elegirCamion($event)" />
        } @else {
          <div class="mapa-vacio">
            @if (cartrackConfigurado() === false) { <p><b>Cartrack no está conectado.</b> Cuando lo esté, aquí verás los camiones en tiempo real.</p> }
            @else if (cartrackConfigurado() === null) { <p>Cargando la posición de los camiones…</p> }
            @else { <p>Cartrack no ha enviado posiciones todavía.</p> }
          </div>
        }
      </section>

      <section class="panel o-portes">
        <div class="panel-cab"><h2>Agenda de hoy</h2><a class="btn chico" routerLink="/agenda">Ver agenda</a></div>
        @if (portesOrden().length) {
          <table class="tabla">
            <thead><tr><th>Hora</th><th>Conductor</th><th>Porte</th><th>Cliente</th><th>DeCA</th><th>Estado</th></tr></thead>
            <tbody>@for (p of portesOrden(); track p.id) {
              <tr [class.apagado]="p.estado === 'anulado'">
                <td class="num">{{ p.hora || '—' }}</td>
                <td class="nw">{{ m.nombreUsuario(p.conductor_id) }}</td>
                <td class="ancha"><div class="t">{{ ruta(p) }}</div><div class="s">{{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}</div></td>
                <td>{{ m.nombreCliente(p.cliente_id) }}</td>
                <td>@if (p.deca_numero) { <button class="enlace" (click)="decaVer.set(p)">Ver QR</button> } @else { <span class="pill malo">Falta</span> }</td>
                <td><span class="pill" [class.ok]="p.estado === 'hecho'" [class.aviso-p]="p.estado === 'encurso'">{{ estadoPorte(p) }}</span></td>
              </tr> }</tbody>
          </table>
        } @else { <p class="nota">No hay portes para hoy. <a routerLink="/agenda">Planificar en la agenda</a></p> }
      </section>

      }
      <section class="panel o-servicios">
        <div class="panel-cab"><h2>Portes hechos hoy</h2><a class="btn chico" routerLink="/portes">Todos</a></div>
        @if (albaranesHoy().length) {
          <table class="tabla">
            <thead><tr><th>Albarán</th><th>Hora</th><th>Conductor</th><th>Porte</th><th>Cliente</th><th class="der">Importe</th><th>Firma</th></tr></thead>
            <tbody>@for (a of albaranesHoy(); track a.id) {
              <tr class="pulsable" (click)="detalle.set(a)">
                <td class="num">{{ a.numero ?? '—' }}</td><td class="num">{{ a.hora || '—' }}</td>
                <td class="nw">{{ m.nombreUsuario(a.conductor_id) }}</td>
                <td class="ancha"><div class="t">{{ ruta(a) }}</div><div class="s">{{ tipos[a.tipo] }} de {{ a.maquina || 'maquinaria' }}</div></td>
                <td>{{ m.nombreCliente(a.cliente_id) }}</td>
                <td class="der importe">{{ eur(a.importe) }}</td>
                <td><span class="pill" [class.ok]="a.con_firma" [class.aviso-p]="!a.con_firma">{{ a.pendiente ? 'Sin enviar' : a.con_firma ? 'Firmado' : 'Sin firma' }}</span></td>
              </tr> }</tbody>
          </table>
        } @else { <p class="nota">Todavía no se ha hecho ningún porte hoy.</p> }
      </section>
    }
  </div>

  <aside class="hoy-lateral">
  @if (auth.conductor()) {
    <div class="o-yo">
    @if (auth.gestion()) { <h3 class="lat-tit">{{ m.fichajes() ? 'Mi jornada' : 'Mis portes' }}</h3> }
    @if (misAvisos().length) { <div class="aviso">{{ misAvisos() }}</div> }

    @if (m.fichajes()) {
    <section class="tarjeta">
      <div class="fila entre">
        <div><div class="nota">Registro de jornada</div><div class="ruta">{{ textoEstado() }}</div></div>
        <div class="derecha"><div class="reloj">{{ horas() }}</div><div class="nota">trabajado hoy</div></div>
      </div>
      <div class="acciones">
        @for (tipo of t.posibles(); track tipo) {
          <button class="btn" [class.primario]="tipo === 'entrada' || tipo === 'reanudar'" [class.oscuro]="tipo === 'salida'"
                  (click)="fichar(tipo)" [disabled]="ocupado()">{{ etiquetas[tipo] }}</button>
        }
      </div>
      @if (t.fichajes().length) {
        <div class="marcas">@for (f of t.fichajes(); track f.id) {
          <span class="mf" [class.pend]="f.pendiente" [class.anul]="f.anulado">{{ et(f.tipo) }} {{ hhmm(f.ts) }}</span> }</div>
      }
    </section>
    }

    @if (!m.fichajes()) {
      <button class="btn primario bloque nuevo-porte" (click)="nuevoAlbaran(null)">Nuevo porte</button>
    } @else {
    @if (t.jornada(); as j) {
      <section class="tarjeta jornada">
        <div class="fila entre">
          <div><div class="ruta">{{ m.nombreVehiculo(j.vehiculo_id) }}</div>
            <div class="nota">Salida a las {{ hhmm(j.inicio) }} con {{ j.km_inicio.toLocaleString('es-ES') }} km</div></div>
          <span class="pill" [class.ok]="!j.pendiente" [class.aviso-p]="j.pendiente">{{ j.pendiente ? 'Sin enviar' : 'En jornada' }}</span>
        </div>
        <div class="acciones">
          <button class="btn primario" (click)="nuevoAlbaran(null)">Nuevo porte</button>
          <button class="btn" (click)="abrirCierre()">Cerrar jornada</button>
        </div>
      </section>
    } @else {
      <section class="tarjeta jornada">
        <div class="ruta">Aún no has empezado la jornada con el camión</div>
        <p class="nota">Elige el camión: los kilómetros de salida se rellenan solos.</p>
        <button class="btn primario bloque" (click)="abrirInicio()">Empezar jornada</button>
      </section>
    }
    }

    @if (misPortes().length) {
      <h3>Mis portes de hoy ({{ pendientesHoy() }} por hacer)</h3>
      <div class="lista">
        @for (p of misPortes(); track p.id) {
          <div class="item">
            <div class="crece">
              <div class="t">{{ p.hora ? p.hora + ', ' : '' }}{{ ruta(p) }}</div>
              <div class="s">{{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}, {{ m.nombreCliente(p.cliente_id) }}</div>
              @if (p.notas) { <div class="s">{{ p.notas }}</div> }
              @if (p.deca_numero) { <button class="enlace nota" (click)="decaVer.set(p)">DeCA {{ p.deca_numero }}: ver QR</button> }
              @else { <span class="pill malo">Sin DeCA</span> }
            </div>
            <div class="columna">
              @if (p.estado === 'hecho') { <span class="pill ok">Hecho</span> }
              @else {
                @if (p.estado === 'encurso') { <span class="pill aviso-p">En curso desde {{ hhmm(p.inicio) }}</span> }
                @else { <button class="btn" (click)="empezarPorte(p)">Empezar porte</button> }
                <button class="btn primario" (click)="nuevoAlbaran(p)">Hacer porte</button>
              }
            </div>
          </div>
        }
      </div>
    }

    @if (!auth.gestion()) {
      <h3>Próximos días</h3>
      @for (d of proximosPorDia(); track d[0]) {
        <div class="prox-dia">{{ fechaLarga(d[0]) }}</div>
        <div class="lista">@for (p of d[1]; track p.id) {
          <div class="item"><div class="crece">
            <div class="t">{{ p.hora ? p.hora + ', ' : '' }}{{ ruta(p) }}</div>
            <div class="s">{{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}, {{ m.nombreCliente(p.cliente_id) }}{{ p.vehiculo_id ? ', ' + m.nombreVehiculo(p.vehiculo_id) : '' }}</div>
            @if (p.notas) { <div class="s">{{ p.notas }}</div> }
          </div>@if (!p.deca_numero) { <span class="pill">DeCA pendiente</span> }</div>
        }</div>
      } @empty { <p class="nota">No tienes portes asignados para los próximos días.</p> }

      <h3>Mis portes hechos hoy</h3>
      @if (misAlbaranes().length) {
        <div class="lista">@for (a of misAlbaranes(); track a.id) {
          <button class="item" (click)="detalle.set(a)">
            <div class="crece"><div class="t">{{ ruta(a) }}</div><div class="s">{{ tipos[a.tipo] }} de {{ a.maquina || 'maquinaria' }}, {{ m.nombreCliente(a.cliente_id) }}</div></div>
            <div class="columna"><b class="importe">{{ eur(a.importe) }}</b>
              @if (a.pendiente || !a.con_firma) { <span class="pill aviso-p">{{ a.pendiente ? 'Sin enviar' : 'Sin firma' }}</span> }</div>
          </button> }</div>
      } @else { <p class="nota">{{ t.jornada() || !m.fichajes() ? 'Cuando termines una carga o descarga, regístrala con fotos y la firma del receptor.' : 'Empieza la jornada para hacer albaranes.' }}</p> }
    }
    </div>
  }

  @if (auth.gestion() && !auth.encargado()) {
    <section class="panel o-flota">
      <div class="panel-cab"><h2>Cobros</h2><a class="btn chico" routerLink="/facturas">Facturas</a></div>
      @for (f of cobros(); track f.id) {
        <a class="cobro" routerLink="/facturas">
          <div class="crece"><div class="t">{{ f.codigo }} · {{ f.cliente['nombre'] }}</div>
            <div class="s">Vence el {{ fechaCorta(f.vencimiento) }}</div></div>
          <div class="derecha"><b class="importe">{{ eur(f.total) }}</b>
            <span class="pill" [class.malo]="dias(f) < 0" [class.aviso-p]="dias(f) >= 0">{{ dias(f) < 0 ? 'Vencida hace ' + (-dias(f)) + ' d' : dias(f) === 0 ? 'Vence hoy' : 'En ' + dias(f) + ' d' }}</span></div>
        </a>
      } @empty { <p class="nota">No hay facturas pendientes de cobro.</p> }
      @if ((resumenMes()?.por_facturar?.albaranes ?? 0) > 0) {
        <a class="btn primario bloque" routerLink="/facturas" style="margin-top:12px">Facturar {{ resumenMes()!.por_facturar.albaranes }} portes pendientes</a>
      }
    </section>
  }
  @if (auth.encargado()) {
    <section class="panel o-flota">
      <div class="panel-cab"><h2>Camiones</h2>@if (camiones().length) { <span class="pill ok">Cartrack</span> }</div>
      @for (c of camionesOrden(); track c.matricula) {
        <button class="camion" [class.sel]="camionSel() === c.matricula" (click)="elegirCamion(c.matricula)">
          <span class="camion-ico" [style.background]="color(c)"><app-icono nombre="flota" [tam]="17" /></span>
          <div class="crece"><div class="t">{{ c.matricula }}{{ c.nombre && c.nombre !== c.matricula ? ' · ' + c.nombre : '' }}</div>
            <div class="s">{{ estadoCamion(c) }}{{ conductorDe(c) ? ', ' + conductorDe(c) : '' }}</div></div>
          <div class="derecha"><div class="t num">{{ (c.km_hoy || 0).toLocaleString('es-ES', { maximumFractionDigits: 0 }) }} km</div><div class="s">hoy</div></div>
        </button>
        @if (camionSel() === c.matricula) {
          <div class="camion-ficha">
            <dl class="kv">
              <dt>Matrícula</dt><dd>{{ c.matricula }}</dd>
              <dt>Cuentakilómetros</dt><dd>{{ (c.odometro_km ?? 0).toLocaleString('es-ES', { maximumFractionDigits: 0 }) }} km</dd>
              <dt>Hoy</dt><dd>{{ c.viajes_hoy }} {{ c.viajes_hoy === 1 ? 'viaje' : 'viajes' }}, {{ minutos(c.marcha_hoy_s / 60) }} en marcha</dd>
              @if (c.combustible != null) { <dt>Depósito</dt><dd>{{ c.combustible }} %</dd> }
              <dt>Último dato</dt><dd>{{ c.evento_ts ? hhmm(fecha(c.evento_ts)) : '—' }}</dd>
              @if (cursoDe(c); as p) { <dt>En curso</dt><dd>{{ tipos[p.tipo] }} de {{ p.maquina || 'maquinaria' }}, {{ ruta(p) }}</dd> }
            </dl>
            @if (!c.vehiculo_id) { <p class="nota">Este camión está en Cartrack pero no en los camiones de la app.</p> }
            @else { <a class="btn chico" routerLink="/camiones" [queryParams]="{ vista: 'rutas', camion: c.vehiculo_id }">Ver el recorrido de hoy</a> }
          </div>
        }
      } @empty {
        @if (cartrackConfigurado() === false) { <p class="nota">Conecta Cartrack para ver aquí la posición y los km de cada camión.</p> }
        @else { <p class="nota">Sin datos de los camiones.</p> }
      }
      @if (sinFlota().length) {
        <div class="aviso info" style="margin-top:12px">
          {{ sinFlota().length === 1 ? 'Hay 1 camión de Cartrack que no está' : 'Hay ' + sinFlota().length + ' camiones de Cartrack que no están' }} en los camiones de la app
          ({{ sinFlotaTxt() }}).
          <button class="btn primario bloque" style="margin-top:10px" (click)="importar()" [disabled]="ocupado()">Darlos de alta</button>
        </div>
      }
    </section>

    <section class="panel o-equipo">
      <div class="panel-cab"><h2>El equipo hoy</h2>@if (m.fichajes()) { <a class="btn chico" routerLink="/fichajes">Fichajes</a> }</div>
      @for (e of equipo(); track e.u.id) {
        <div class="persona">
          <span class="avatar" [class.on]="e.estado === 'trabajando'" [class.pausa]="e.estado === 'pausa'">{{ iniciales(e.u.nombre) }}</span>
          <div class="crece">
            <div class="fila entre" style="margin:0"><b>{{ e.u.nombre }}</b>
              <span class="pill" [class.ok]="e.estado === 'trabajando'" [class.aviso-p]="e.estado === 'pausa'">{{ e.etiqueta }}</span></div>
            <div class="s">{{ e.texto }}</div>
            @if (e.jornada && m.fichajes()) { <div class="s">{{ m.nombreVehiculo(e.jornada.vehiculo_id) }}: {{ e.jornada.fin ? 'jornada cerrada, ' + ((e.jornada.km_fin ?? 0) - e.jornada.km_inicio) + ' km' : 'salió a las ' + hhmm(e.jornada.inicio) }}</div> }
            @for (p of e.curso; track p.id) { <div class="s curso">En curso: {{ ruta(p) }} ({{ m.nombreCliente(p.cliente_id) }})</div> }
            @if (e.portes.length || e.albaranes.length) { <div class="s">{{ e.portes.length ? hechos(e.portes) + ' de ' + e.portes.length + ' portes' : '' }}{{ e.portes.length && e.albaranes.length ? ', ' : '' }}{{ e.albaranes.length ? e.albaranes.length + (e.albaranes.length === 1 ? ' albarán, ' : ' albaranes, ') + eur(suma(e.albaranes)) : '' }}</div> }
          </div>
        </div>
      } @empty {
        @if (equipoCargado()) { <p class="nota">Solo estás tú. Da de alta a los conductores en <a routerLink="/equipo">Equipo</a>.</p> }
        @else { <p class="nota">Sin datos del equipo (hace falta conexión).</p> }
      }
    </section>
  }
  </aside>
  </div>
  </div>

  @if (hoja() === 'inicio') {
    <div class="hoja-fondo" (click)="cerrarHoja($event)">
      <form class="hoja" (ngSubmit)="empezar()">
        <div class="hoja-cab"><h2>Empezar jornada</h2><button type="button" class="x" (click)="hoja.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Camión</span>
          <app-desplegable name="v" [(ngModel)]="vehiculoId" (ngModelChange)="cambiarVehiculo()" [requerido]="true" [opciones]="m.opcCamiones()" vacio="Elige camión" etiqueta="Camión" /></label>
        @if (ultimo()?.km != null && !editarKm()) {
          <div class="aviso info">
            Sales con {{ ultimo()!.km!.toLocaleString('es-ES') }} km, {{ ultimo()!.fuente === 'cartrack' ? 'leídos del cuentakilómetros (Cartrack)' : 'los del último cierre (' + fechaCorta(ultimo()!.fecha) + (ultimo()!.conductor ? ', ' + ultimo()!.conductor : '') + ')' }}.
            <button type="button" class="enlace" (click)="editarKm.set(true)">No coincide</button>
          </div>
        } @else if (vehiculoId) {
          <label class="campo"><span>Kilómetros al salir</span><input name="km" type="number" inputmode="numeric" min="0" [(ngModel)]="km" required></label>
        }
        @if (m.fichajes() && t.estado().estado === 'fuera') { <label class="check"><input type="checkbox" name="fe" [(ngModel)]="ficharTambien"> Fichar también la entrada</label> }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primario bloque" [disabled]="ocupado()">Empezar jornada</button>
      </form>
    </div>
  }

  @if (hoja() === 'cierre') {
    <div class="hoja-fondo" (click)="cerrarHoja($event)">
      <form class="hoja" (ngSubmit)="cerrar()">
        <div class="hoja-cab"><h2>Cerrar jornada</h2><button type="button" class="x" (click)="hoja.set(null)" aria-label="Cerrar">✕</button></div>
        <label class="campo"><span>Kilómetros al llegar</span>
          <input name="kf" type="number" inputmode="numeric" [min]="t.jornada()?.km_inicio ?? 0" [(ngModel)]="kmFin" required>
          <small>Salida: {{ t.jornada()?.km_inicio?.toLocaleString('es-ES') }} km{{ kmCartrack() ? '. Rellenado con Cartrack.' : '' }}</small></label>
        <div class="dos">
          <label class="campo"><span>Gasoil (€)</span><input name="g" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="gasoil"></label>
          <label class="campo"><span>Peajes (€)</span><input name="p" type="number" inputmode="decimal" step="0.01" min="0" [(ngModel)]="peajes"></label>
        </div>
        <label class="campo"><span>Incidencias</span><textarea name="o" [(ngModel)]="observaciones" placeholder="Averías, esperas, lo que la oficina deba saber"></textarea></label>
        @if (m.fichajes() && t.estado().estado !== 'fuera') { <label class="check"><input type="checkbox" name="fs" [(ngModel)]="ficharTambien"> Fichar también la salida</label> }
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn oscuro bloque" [disabled]="ocupado()">Cerrar jornada</button>
      </form>
    </div>
  }

  @if (formAlbaran()) { <app-albaran-form [porte]="porteAlbaran()" [jornada]="m.fichajes() ? t.jornada() : null" (cerrar)="albaranCerrado($event)" /> }
  @if (detalle(); as a) { <app-albaran-detalle [a]="a" (cerrar)="detalle.set(null); $event && cargar()" /> }
  @if (decaVer(); as p) { <app-deca [porte]="p" (cerrar)="decaVer.set(null)" /> }
  `,
})
export class HoyComponent implements OnDestroy {
  auth = inject(AuthService);
  t = inject(TrabajoService);
  m = inject(MaestrosService);
  private datos = inject(DatosService);
  private sincro = inject(SincroService);
  private srv = inject(ServiciosService);
  private sub: Subscription;

  hoy = fechaLarga(diaLocal()); fechaLarga = fechaLarga;
  minutos = minutos;
  hhmm = hhmm; fechaCorta = fechaCorta; eur = eur; ruta = rutaTxt; tipos = TIPOS_SERVICIO;
  etiquetas: Record<TipoFichaje, string> = { entrada: 'Fichar entrada', pausa: 'Pausa', reanudar: 'Volver de la pausa', salida: 'Fichar salida' };
  cortas: Record<string, string> = { entrada: 'Entrada', pausa: 'Pausa', reanudar: 'Vuelta', salida: 'Salida' };
  et = (t: string) => this.cortas[t] ?? t;
  fecha = (s: number) => new Date(s * 1000).toISOString();
  suma = (l: Albaran[]) => l.reduce((a, x) => a + +x.importe, 0);
  hechos = (l: Porte[]) => l.filter(p => p.estado === 'hecho').length;

  nombre = computed(() => (this.auth.usuario()?.nombre ?? '').split(' ')[0]);
  horas = computed(() => minutos(this.t.minutosHoy()).replace(' min', ''));
  textoEstado = computed(() => {
    const e = this.t.estado();
    if (e.estado === 'trabajando') return `Trabajando desde las ${hhmm(e.desde)}`;
    if (e.estado === 'pausa') return `En pausa desde las ${hhmm(e.desde)}`;
    return e.desde ? `Salida fichada a las ${hhmm(e.desde)}` : 'Sin fichar hoy';
  });
  misAvisos = computed(() => {
    const u = this.auth.usuario(); if (!u) return '';
    const l: string[] = [];
    for (const [k, n] of [['carnet', 'Carnet'], ['cap', 'CAP'], ['tarjeta_tacografo', 'Tarjeta de tacógrafo'], ['apto_medico', 'Apto médico']] as const) {
      const v = u[k]; if (!v) continue;
      const d = Math.round((new Date(v).getTime() - new Date(diaLocal()).getTime()) / 86400000);
      if (d < 0) l.push(`${n}: caducó hace ${-d} días`); else if (d <= 30) l.push(`${n}: caduca en ${d} días`);
    }
    return l.join('. ');
  });

  portesHoy = signal<Porte[]>([]);
  proximos = signal<Porte[]>([]);
  proximosPorDia = computed(() => {
    const m = new Map<string, Porte[]>();
    for (const p of [...this.proximos()].sort((a, b) => (a.fecha + (a.hora ?? '99')).localeCompare(b.fecha + (b.hora ?? '99'))))
      m.set(p.fecha, [...(m.get(p.fecha) ?? []), p]);
    return [...m.entries()];
  });
  albaranesHoy = signal<Albaran[]>([]);
  misPortes = computed(() => this.portesHoy().filter(p => p.conductor_id === this.auth.usuario()?.id).sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99')));
  pendientesHoy = computed(() => this.misPortes().filter(p => p.estado !== 'hecho').length);
  misAlbaranes = computed(() => this.albaranesHoy().filter(a => a.conductor_id === this.auth.usuario()?.id));

  hoja = signal<'inicio' | 'cierre' | null>(null);
  ocupado = signal(false); error = signal('');
  ultimo = signal<UltimoKm | null>(null);
  editarKm = signal(false); kmCartrack = signal(false);
  vehiculoId = ''; km: number | null = null; ficharTambien = true;
  kmFin: number | null = null; gasoil: number | null = null; peajes: number | null = null; observaciones = '';

  formAlbaran = signal(false); porteAlbaran = signal<Porte | null>(null);
  detalle = signal<Albaran | null>(null); decaVer = signal<Porte | null>(null);

  equipo = signal<FichaEquipo[]>([]);
  equipoCargado = signal(false);
  estados = signal<Record<string, EstadoServidor>>({});
  camiones = signal<CamionCartrack[]>([]);
  cartrackConfigurado = signal<boolean | null>(null);
  jornadasHoy = signal<Jornada[]>([]);
  camionSel = signal<string | null>(null);
  actualizado = signal('');
  cargando = signal(false);
  mapa = viewChild(MapaComponent);
  private reloj?: ReturnType<typeof setInterval>;

  portesActivos = computed(() => this.portesHoy().filter(p => p.estado !== 'anulado'));
  portesOrden = computed(() => [...this.portesHoy()].sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99')));
  enCurso = computed(() => this.portesHoy().filter(p => p.estado === 'encurso'));
  sinDeca = computed(() => this.portesActivos().filter(p => p.estado !== 'hecho' && !p.deca_numero).length);
  sinFirma = computed(() => this.albaranesHoy().filter(a => !a.con_firma).length);
  plantilla = computed(() => this.m.usuarios().filter(u => u.activo && u.roles.includes('conductor')).length);
  trabajando = computed(() => Object.values(this.estados()).filter(e => e.estado === 'trabajando').length);
  conPortes = computed(() => new Set([...this.portesHoy().filter(p => p.estado !== 'anulado').map(p => p.conductor_id),
    ...this.albaranesHoy().map(a => a.conductor_id)]).size);
  enJornada = computed(() => new Set(this.jornadasHoy().filter(j => !j.fin).map(j => j.usuario_id)).size);
  kpiCamiones = computed(() => {
    const c = this.camiones();
    if (c.length) {
      const n = c.filter(x => x.contacto && (x.velocidad ?? 0) > 3).length;
      return { valor: `${n} de ${c.length}`, texto: n === 1 ? 'camión en marcha ahora' : 'camiones en marcha ahora' };
    }
    const n = new Set(this.portesHoy().filter(p => p.estado === 'encurso' && p.vehiculo_id).map(p => p.vehiculo_id)).size;
    return { valor: `${n}`, texto: n === 1 ? 'camión en un porte ahora' : 'camiones en un porte ahora' };
  });
  camionesOrden = computed(() => [...this.camiones()].sort((a, b) =>
    this.rango(b) - this.rango(a) || (a.nombre ?? a.matricula).localeCompare(b.nombre ?? b.matricula, 'es', { numeric: true })));
  sinFlota = computed(() => this.camiones().filter(c => !c.vehiculo_id));
  sinFlotaTxt = computed(() => this.sinFlota().map(c => c.matricula).join(', '));
  puntos = computed<PuntoMapa[]>(() => this.camiones().filter(c => c.lat != null && c.lon != null).map(c => {
    const v = Math.round(c.velocidad ?? 0), con = this.conductorDe(c);
    return { id: c.matricula, lat: c.lat!, lon: c.lon!, color: this.color(c), nombre: c.matricula,
      detalle: c.contacto && v > 3 ? `${v} km/h${con ? ', ' + con : ''}` : con || undefined,
      titulo: `${c.nombre ?? c.matricula}: ${this.estadoCamion(c)}` };
  }));

  private rango(c: CamionCartrack) { return c.contacto && (c.velocidad ?? 0) > 3 ? 2 : c.contacto ? 1 : 0; }
  color(c: CamionCartrack) { return ['#566570', '#9A5B00', '#2A7548'][this.rango(c)]; }
  private jornadaDe(c: CamionCartrack) { return c.vehiculo_id ? this.jornadasHoy().find(j => j.vehiculo_id === c.vehiculo_id && !j.fin) ?? null : null; }
  /** Quien lleva el camión: el que ha empezado la jornada con él o, si nadie, su conductor habitual (Equipo). */
  conductorDe(c: CamionCartrack) { const j = this.jornadaDe(c); return j ? this.m.nombreUsuario(j.usuario_id) : c.habitual ?? ''; }
  cursoDe(c: CamionCartrack) { const j = this.jornadaDe(c); return j ? this.portesHoy().find(p => p.conductor_id === j.usuario_id && p.estado === 'encurso') ?? null : null; }
  iniciales(n: string) { return n.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase(); }
  estadoPorte(p: Porte) { return { pendiente: 'Pendiente', encurso: `En curso desde ${hhmm(p.inicio)}`, hecho: 'Hecho', anulado: 'Anulado' }[p.estado]; }

  constructor() {
    this.cargar();
    this.sub = this.sincro.enviado.subscribe(() => this.cargar());
    // En la oficina, la posición de los camiones y el estado del equipo se refrescan solos cada minuto
    this.reloj = setInterval(() => { if (this.auth.encargado() && navigator.onLine && document.visibilityState === 'visible') this.cargarEquipo(); }, 60_000);
  }
  ngOnDestroy() { this.sub.unsubscribe(); clearInterval(this.reloj); }

  async cargar() {
    this.cargando.set(true);
    try { await this.cargarTodo(); } finally { this.cargando.set(false); }
  }

  private async cargarTodo() {
    await Promise.all([this.m.cargar(), this.t.cargar()]);
    const hoy = diaLocal();
    const q = this.auth.gestion() ? `desde=${hoy}&hasta=${hoy}` : `desde=${hoy}&hasta=${hoy}`;
    const [p, a] = await Promise.all([this.srv.portes(hoy, hoy), this.srv.albaranes(q, `albaranes:${hoy}`)]);
    this.portesHoy.set(p.portes);
    this.albaranesHoy.set(a.albaranes.filter(x => x.fecha === hoy));
    if (this.auth.encargado()) this.cargarEquipo();
    else if (this.auth.gestion()) this.cargarCobros();
    else {
      // El conductor ve también lo que tiene asignado los próximos días (queda guardado para verlo sin cobertura)
      try { this.proximos.set((await this.srv.portes(sumarDias(hoy, 1), sumarDias(hoy, 10))).portes.filter(x => x.estado !== 'anulado')); } catch { }
    }
  }

  resumenMes = signal<Resumen | null>(null);
  facturasPend = signal<Factura[]>([]);
  /** Facturas por cobrar, primero las vencidas y las que vencen antes. */
  cobros = computed(() => this.facturasPend().filter(f => f.estado === 'emitida' && !f.rectificativa)
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento)).slice(0, 10));
  dias(f: Factura) { return diasHasta(f.vencimiento) ?? 0; }
  async cargarCobros() {
    try {
      const [r, f] = await Promise.all([
        this.datos.obtener<Resumen>('/api/resumen', 'resumen-hoy'),
        this.datos.obtener<Factura[]>('/api/facturas', 'facturas-hoy'),
      ]);
      this.resumenMes.set(r.datos); this.facturasPend.set(f.datos);
      this.actualizado.set(hhmm(new Date().toISOString()));
    } catch { /* sin conexión */ }
  }

  async cargarEquipo() {
    const hoy = diaLocal();
    try {
      const conFichajes = this.m.fichajes();
      const [est, jor, ct] = await Promise.all([
        conFichajes ? this.datos.obtener<Record<string, EstadoServidor>>('/api/fichajes/equipo', 'equipo-hoy')
                    : Promise.resolve({ datos: {} as Record<string, EstadoServidor>, copia: false }),
        this.datos.obtener<Jornada[]>(`/api/jornadas?desde=${hoy}&hasta=${hoy}`, `jornadas:${hoy}`),
        this.datos.obtener<{ configurado: boolean; vehiculos: CamionCartrack[] }>('/api/cartrack/vehiculos', 'cartrack').catch(() => null),
      ]);
      this.jornadasHoy.set(jor.datos); this.estados.set(est.datos); this.equipoCargado.set(!est.copia);
      this.actualizado.set(hhmm(new Date().toISOString()));
      this.camiones.set(ct?.datos.vehiculos ?? []); this.cartrackConfigurado.set(ct?.datos.configurado ?? null);
      const yo = this.auth.usuario()?.id;
      this.equipo.set(this.m.usuarios().filter(u => u.activo && u.id !== yo).map(u => {
        const portes = this.portesHoy().filter(p => p.conductor_id === u.id);
        const js = jor.datos.filter(j => j.usuario_id === u.id);
        let estado: string, etiqueta: string, texto: string;
        if (conFichajes) {
          const e = est.datos[u.id] ?? { estado: 'fuera', desde: null, minutos_hoy: 0 };
          estado = e.estado;
          etiqueta = e.estado === 'trabajando' ? 'Trabajando' : e.estado === 'pausa' ? 'En pausa' : (e.desde ? 'Ha terminado' : 'Sin fichar');
          texto = e.estado === 'fuera'
            ? (e.desde ? `Salida a las ${hhmm(e.desde)}, ${minutos(e.minutos_hoy)}` : 'Todavía no ha fichado')
            : `Desde las ${hhmm(e.desde)}. Lleva ${minutos(e.minutos_hoy)} hoy`;
        } else {
          // Sin fichajes ni jornadas: el estado sale de sus portes de hoy
          const curso = portes.some(p => p.estado === 'encurso');
          const hechosHoy = this.albaranesHoy().some(a => a.conductor_id === u.id);
          const porHacer = portes.filter(p => p.estado === 'pendiente').length;
          const conductor = u.roles.includes('conductor');
          estado = curso ? 'trabajando' : 'fuera';
          etiqueta = !conductor ? 'Oficina' : curso ? 'En un porte' : porHacer ? 'Con portes' : hechosHoy ? 'Portes hechos' : 'Sin portes hoy';
          texto = conductor && u.vehiculo_id ? `Camión ${this.m.nombreVehiculo(u.vehiculo_id)}` : '';
        }
        return { u, estado, etiqueta, texto, jornada: js.find(j => !j.fin) ?? js[0] ?? null, portes,
          curso: portes.filter(p => p.estado === 'encurso'), albaranes: this.albaranesHoy().filter(a => a.conductor_id === u.id) };
      }).sort((a, b) => b.curso.length - a.curso.length || a.u.nombre.localeCompare(b.u.nombre)));
    } catch { /* sin conexión */ }
  }

  estadoCamion(c: CamionCartrack) {
    const v = Math.round(c.velocidad ?? 0);
    return c.contacto && v > 3 ? `En marcha a ${v} km/h` : c.contacto ? 'Parado con el motor en marcha' : 'Apagado';
  }
  elegirCamion(id: string) { this.camionSel.set(this.camionSel() === id ? null : id); }

  async importar() {
    this.ocupado.set(true);
    try {
      const r = await this.srv.importarCartrack();
      await this.m.cargar();
      await this.cargarEquipo();
      alert(r.creados.length ? `Dados de alta: ${r.creados.map(c => c.matricula).join(', ')}.` : 'No había camiones nuevos');
    } catch (e) { alert(textoError(e)); } finally { this.ocupado.set(false); }
  }

  async fichar(tipo: TipoFichaje) {
    this.ocupado.set(true);
    try { await this.t.fichar(tipo); } catch (e) { alert(textoError(e)); } finally { this.ocupado.set(false); }
  }

  async empezarPorte(p: Porte) {
    if (this.m.fichajes() && !this.t.jornada()) { alert('Empieza la jornada antes de salir al porte'); return; }
    if (!p.deca_numero) { alert('Falta el DeCA de este porte: pídeselo al encargado antes de salir'); return; }
    await this.srv.empezar(p);
    this.portesHoy.update(l => l.map(x => x.id === p.id ? { ...x, estado: 'encurso', inicio: new Date().toISOString() } : x));
  }

  nuevoAlbaran(p: Porte | null) {
    if (this.m.fichajes() && !this.t.jornada() && !this.auth.gestion()) { alert('Empieza la jornada antes de hacer albaranes'); return; }
    this.porteAlbaran.set(p); this.formAlbaran.set(true);
  }
  albaranCerrado(ok: boolean) { this.formAlbaran.set(false); if (ok) this.cargar(); }

  abrirInicio() {
    this.error.set(''); this.editarKm.set(false); this.ficharTambien = true; this.km = null;
    this.vehiculoId = this.auth.usuario()?.vehiculo_id ?? '';
    this.hoja.set('inicio'); this.cambiarVehiculo();
  }
  async cambiarVehiculo() {
    this.editarKm.set(false); this.ultimo.set(null); this.km = null;
    if (!this.vehiculoId) return;
    const u = await this.t.ultimoKm(this.vehiculoId);
    this.ultimo.set(u); if (u?.km != null) this.km = u.km;
  }
  async empezar() {
    this.error.set('');
    if (!this.vehiculoId) { this.error.set('Elige el camión'); return; }
    if (this.km == null || this.km < 0) { this.error.set('Indica los kilómetros de salida'); this.editarKm.set(true); return; }
    this.ocupado.set(true);
    try { await this.t.empezarJornada(this.vehiculoId, Math.round(this.km), this.ficharTambien && this.m.fichajes()); this.hoja.set(null); }
    catch (e) { this.error.set(textoError(e)); } finally { this.ocupado.set(false); }
  }
  async abrirCierre() {
    this.error.set(''); this.ficharTambien = true; this.kmFin = null; this.gasoil = null; this.peajes = null; this.observaciones = '';
    this.kmCartrack.set(false); this.hoja.set('cierre');
    const j = this.t.jornada();
    if (j) { const u = await this.t.ultimoKm(j.vehiculo_id); if ((u as any)?.fuente === 'cartrack' && u!.km! >= j.km_inicio) { this.kmFin = u!.km; this.kmCartrack.set(true); } }
  }
  async cerrar() {
    this.error.set('');
    if (this.kmFin == null) { this.error.set('Indica los kilómetros de llegada'); return; }
    this.ocupado.set(true);
    try {
      await this.t.cerrarJornada({ km_fin: Math.round(this.kmFin), gasoil: this.gasoil ?? 0, peajes: this.peajes ?? 0, observaciones: this.observaciones.trim() }, this.ficharTambien && this.m.fichajes());
      this.hoja.set(null);
    } catch (e) { this.error.set((e as Error).message || textoError(e)); } finally { this.ocupado.set(false); }
  }
  cerrarHoja(ev: MouseEvent) { if (ev.target === ev.currentTarget) this.hoja.set(null); }
}
