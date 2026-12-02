import { Usuario, conduce, esEncargado, esGestion } from './core/modelos';

export interface Seccion { ruta: string; texto: string; icono: string; desc: string; }

/** Secciones visibles según el rol. Las cuatro primeras van en la barra inferior del móvil; el resto en «Más». */
export function SECCIONES(u: Usuario | null, fichajes = false): Seccion[] {
  const l: Seccion[] = [{ ruta: '/', texto: 'Hoy', icono: 'hoy', desc: 'Lo del día' }];
  if (esEncargado(u)) {
    l.push({ ruta: '/agenda', texto: 'Agenda', icono: 'agenda', desc: 'Portes asignados y DeCA' },
      { ruta: '/portes', texto: 'Portes', icono: 'servicios', desc: 'Portes hechos: albaranes con fotos y firma' },
      { ruta: '/resumen', texto: 'Resumen', icono: 'resumen', desc: 'Cifras del mes y avisos' },
      { ruta: '/facturas', texto: 'Facturas', icono: 'facturas', desc: 'Emisión, cobros y reclamaciones' },
      { ruta: '/gastos', texto: 'Gastos', icono: 'gastos', desc: 'Taller, gasoil, seguros…' },
      { ruta: '/clientes', texto: 'Clientes', icono: 'clientes', desc: 'Datos, tarifas y lo que deben' });
    if (fichajes) l.push({ ruta: '/fichajes', texto: 'Fichajes', icono: 'fichajes', desc: 'Registro de jornada del equipo' });
    l.push({ ruta: '/equipo', texto: 'Equipo', icono: 'equipo', desc: 'Usuarios y caducidades' },
      { ruta: '/camiones', texto: 'Camiones', icono: 'flota', desc: 'Recorridos, ITV, seguro y tacógrafo' },
      { ruta: '/ajustes', texto: 'Ajustes', icono: 'ajustes', desc: 'Datos de empresa y logo' });
  } else if (esGestion(u)) {
    // Oficina: solo facturación
    l.push({ ruta: '/portes', texto: 'Portes', icono: 'servicios', desc: 'Portes hechos: albaranes con fotos y firma' },
      { ruta: '/facturas', texto: 'Facturas', icono: 'facturas', desc: 'Emisión, cobros y reclamaciones' },
      { ruta: '/resumen', texto: 'Resumen', icono: 'resumen', desc: 'Por facturar y pendiente de cobro' },
      { ruta: '/clientes', texto: 'Clientes', icono: 'clientes', desc: 'Datos, tarifas y lo que deben' });
  } else {
    if (conduce(u)) l.push({ ruta: '/portes', texto: 'Portes', icono: 'servicios', desc: 'Mis portes y albaranes' },
      { ruta: '/gastos', texto: 'Gastos', icono: 'gastos', desc: 'Tickets de gasoil, peajes, dietas…' });
    if (fichajes) l.push({ ruta: '/fichajes', texto: 'Fichajes', icono: 'fichajes', desc: 'Mi registro de jornada' });
    l.push({ ruta: '/camiones', texto: 'Camiones', icono: 'flota', desc: 'Camiones y documentación' });
  }
  return l;
}
