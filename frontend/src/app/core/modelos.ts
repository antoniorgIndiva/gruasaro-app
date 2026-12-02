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
}

export interface Vehiculo {
  id: string;
  nombre: string;
  matricula: string | null;
  tipo: string | null;
  itv: string | null;
  seguro: string | null;
  tacografo: string | null;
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
