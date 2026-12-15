export type Rol = 'encargado' | 'oficina' | 'conductor';
export type TipoFichaje = 'entrada' | 'pausa' | 'reanudar' | 'salida';
export type EstadoFichaje = 'fuera' | 'trabajando' | 'pausa';

export interface Usuario {
  id: string;
  usuario: string;
  nombre: string;
  roles: Rol[];
  activo: boolean;
  debe_cambiar_password: boolean;
  vehiculo_id: string | null;
  telefono: string | null;
  carnet: string | null;
  cap: string | null;
  tarjeta_tacografo: string | null;
  apto_medico: string | null;
}

export interface Vehiculo {
  id: string;
  nombre: string;
  matricula: string | null;
  tipo: string | null;
  marca?: string | null;
  modelo?: string | null;
  anio?: number | null;
  color?: string | null;
  bastidor?: string | null;
  cartrack_id?: string | null;
  itv: string | null;
  seguro: string | null;
  tacografo: string | null;
  tarjeta_transporte: string | null;
  remolque_de_id?: string | null;
  notas: string | null;
  activo: boolean;
}

export interface Cliente {
  id: string;
  nombre: string;
  cif: string | null;
  direccion: string | null;
  poblacion: string | null;
  cp: string | null;
  telefono: string | null;
  email: string | null;
  contacto: string | null;
  tarifa_servicio: number;
  tarifa_km: number;
  tarifa_hora: number;
  dias_pago: number;
  notas: string | null;
  activo: boolean;
}

export interface Jornada {
  id: string;
  usuario_id?: string;
  vehiculo_id: string;
  fecha?: string;
  inicio: string;
  km_inicio: number;
  fin: string | null;
  km_fin: number | null;
  gasoil?: number;
  peajes?: number;
  observaciones?: string | null;
  pendiente?: boolean;
}

export interface Fichaje {
  id: string;
  usuario_id?: string;
  tipo: TipoFichaje | 'anulacion';
  fecha?: string;
  ts: string;
  recibido_en?: string;
  origen?: string;
  motivo?: string | null;
  anula_id?: string | null;
  anulado?: boolean;
  pendiente?: boolean;
}

export interface DiaFichajes {
  fecha: string;
  entrada: string | null;
  salida: string | null;
  minutos_trabajo: number;
  minutos_pausa: number;
  minutos_extra: number;
  incompleto: boolean;
  fichajes: Fichaje[];
}

export interface MesFichajes {
  usuario_id: string;
  mes: string;
  dias: DiaFichajes[];
  minutos_trabajo: number;
  minutos_ordinarios: number;
  minutos_extra: number;
  firmado_en: string | null;
}

export interface EstadoServidor {
  estado: EstadoFichaje;
  desde: string | null;
  minutos_hoy: number;
}

export const esGestion = (u: Usuario | null) => !!u && u.roles.some(r => r === 'encargado' || r === 'oficina');
export const esEncargado = (u: Usuario | null) => !!u && u.roles.includes('encargado');
export const conduce = (u: Usuario | null) => !!u && u.roles.includes('conductor');

// ── Fase 2 ───────────────────────────────────────────────
export type TipoServicio = 'entrega' | 'recogida' | 'traslado';
export const TIPOS_SERVICIO: Record<TipoServicio, string> = { entrega: 'Entrega', recogida: 'Recogida', traslado: 'Traslado' };

export interface Empresa {
  nombre_comercial: string; titular: string | null; nif: string | null; direccion: string | null; apartado: string | null;
  telefono: string | null; email: string | null; iva_pct: number; retencion_pct: number; tiene_logo: boolean; jornada_diaria_horas: number;
  fichajes_activo: boolean;
}

export interface Porte {
  concepto?: string | null; chasis?: string | null;
  id: string; fecha: string; hora: string | null; conductor_id: string; vehiculo_id: string | null; cliente_id: string;
  tipo: TipoServicio; maquina: string | null; ctr: string | null; maq: string | null; origen: string | null; destino: string | null;
  importe: number | null; notas: string | null; estado: 'pendiente' | 'encurso' | 'hecho' | 'anulado'; inicio: string | null;
  albaran_id: string | null; deca_numero: string | null; deca_url: string | null; deca_emitido_en: string | null; deca_simulado: boolean;
}

export interface Albaran {
  concepto?: string | null; chasis?: string | null;
  id: string; numero: number | null; fecha: string; hora: string | null; conductor_id: string; vehiculo_id: string | null;
  jornada_id: string | null; porte_id: string | null; cliente_id: string; tipo: TipoServicio; maquina: string | null;
  ctr: string | null; maq: string | null; origen: string | null; destino: string | null; km: number; horas_espera: number;
  importe: number; importe_manual: boolean; receptor: string | null; receptor_dni: string | null; observaciones: string | null;
  con_firma: boolean; num_fotos: number; factura_id: string | null; creado_en: string; pendiente?: boolean;
}

export interface LineaFactura { albaran_id: string; albaran_numero: number; descripcion: string; km: number; importe: number; }

export interface Factura {
  id: string; codigo: string; rectificativa: boolean; rectifica_id: string | null; motivo: string | null; fecha: string;
  cliente_id: string; cliente: Record<string, string | null>; emisor: Record<string, string | null>; lineas: LineaFactura[];
  base: number; iva_pct: number; iva: number; ret_pct: number; ret: number; total: number; vencimiento: string;
  estado: 'emitida' | 'cobrada' | 'rectificada'; fecha_cobro: string | null;
}

export const CATEGORIAS_GASTO = ['Gasoil', 'AdBlue', 'Taller y reparaciones', 'Neumáticos', 'Recambios', 'Peajes', 'ITV', 'Seguro',
  'Tacógrafo', 'Lavado', 'Dietas', 'Impuestos y tasas', 'Otros'];
export const FORMAS_PAGO = ['Tarjeta', 'Transferencia', 'Efectivo', 'Domiciliación'];

export interface Gasto {
  id: string; fecha: string; categoria: string; total: number; iva_pct: number; vehiculo_id: string | null; conductor_id: string | null;
  proveedor: string | null; num_factura: string | null; pago: string | null; notas: string | null; con_foto: boolean; origen: 'oficina' | 'jornada';
}

export interface AvisoCaducidad { tipo: 'vehiculo' | 'usuario'; ref: string; nombre: string; documento: string; fecha: string; dias: number; grave: boolean; }

export interface Resumen {
  mes: string;
  por_facturar: { importe: number; albaranes: number };
  pendiente_cobro: { importe: number; facturas: number; vencidas: number; importe_vencido: number };
  servicios_mes: { importe: number; albaranes: number };
  km_mes: number; gastos_mes: number;
  por_conductor: { conductor_id: string; nombre: string; servicios: number; importe: number; km: number; porcentaje: number }[];
  avisos: AvisoCaducidad[];
}

export interface CamionCartrack {
  vehiculo_id: string | null; nombre: string | null; habitual?: string | null; km_hoy: number; marcha_hoy_s: number; viajes_hoy: number; matricula: string; lat: number | null; lon: number | null; velocidad: number | null; contacto: boolean | null;
  odometro_km: number | null; combustible: number | null; evento_ts: number | null;
}
