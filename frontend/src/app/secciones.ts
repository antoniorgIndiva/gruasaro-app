import { Usuario, conduce, esEncargado, esGestion } from './core/modelos';

export interface Seccion { ruta: string; texto: string; icono: string; desc: string; }

/** Secciones visibles según el rol. Las cuatro primeras van en la barra inferior del móvil; el resto en «Más». */
export function SECCIONES(u: Usuario | null): Seccion[] {
  const l: Seccion[] = [{ ruta: '/', texto: 'Hoy', icono: '◷', desc: 'Jornada, portes y equipo' }];
  if (esGestion(u)) {
    l.push({ ruta: '/agenda', texto: 'Agenda', icono: '📅', desc: 'Portes asignados y DeCA' },
      { ruta: '/servicios', texto: 'Servicios', icono: '🧾', desc: 'Albaranes con fotos y firma' },
      { ruta: '/resumen', texto: 'Resumen', icono: '📊', desc: 'Cifras del mes y avisos' },
      { ruta: '/facturas', texto: 'Facturas', icono: '💶', desc: 'Emisión, cobros y reclamaciones' },
      { ruta: '/gastos', texto: 'Gastos', icono: '⛽', desc: 'Taller, gasoil, seguros…' },
      { ruta: '/clientes', texto: 'Clientes', icono: '🏢', desc: 'Datos, tarifas y lo que deben' },
      { ruta: '/fichajes', texto: 'Fichajes', icono: '⏱', desc: 'Registro de jornada del equipo' },
      { ruta: '/equipo', texto: 'Equipo', icono: '👥', desc: 'Usuarios y caducidades' },
      { ruta: '/flota', texto: 'Flota', icono: '🚚', desc: 'Camiones, ITV, seguro y tacógrafo' },
      { ruta: '/ajustes', texto: 'Ajustes', icono: '⚙', desc: 'Datos de empresa y logo' });
  } else {
    if (conduce(u)) l.push({ ruta: '/servicios', texto: 'Servicios', icono: '🧾', desc: 'Mis albaranes' });
    l.push({ ruta: '/fichajes', texto: 'Fichajes', icono: '⏱', desc: 'Mi registro de jornada' },
      { ruta: '/flota', texto: 'Flota', icono: '🚚', desc: 'Camiones' });
  }
  void esEncargado;
  return l;
}
