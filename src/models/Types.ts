/**
 * TIPOS GLOBALES DE LA APLICACIÓN
 * ================================
 * Un solo archivo con todos los tipos compartidos entre páginas y componentes.
 * Importá desde aquí: import type { Cliente, Alquiler, Pago } from '../models/types';
 *
 * NOTA: Estos tipos son para la UI (usan string para fechas en lugar de Timestamp
 * de Firestore). Los modelos de Firestore (con Timestamp) están en sus propios
 * archivos en esta misma carpeta (Cliente.ts, Alquiler.ts, Pago.ts).
 */

// ─── ALQUILER ───────────────────────────────────────────────
export type TipoVehiculo  = 'pesado' | 'liviano' | 'moto';
export type TipoContrato  = 'diurno' | 'nocturno' | 'ambos';
export type PeriodoCobro  = 'semanal' | 'quincenal' | 'mensual' ; //| 'cuatrimestral';
export type EstadoAlquiler = 'activo' | 'suspendido';
export type EstadoCobro = 'vencido' | 'hoy' | 'por-vencer' | 'al-dia';

export interface Alquiler {
  placa: string;
  clienteId: string;
  tipoVehiculo: TipoVehiculo;
  tipoContrato: TipoContrato;
  periodo: PeriodoCobro;
  monto: number;
  proximoPago: string;      // ISO date string 'YYYY-MM-DD' (en UI)
  placasAnteriores?: string[]; // si se corrigió la placa: sus pagos viejos siguen con estas
  estado: EstadoAlquiler;
}

// ─── CLIENTE ────────────────────────────────────────────────
export interface Cliente {
  id: string;
  nombre: string;
  cedula?: string | null;
  telefono?: string | null;
  correo?: string | null;
  createdAt: string | null; // ISO date string, null si no se conoce
  archivado: boolean;
  alquileres: Alquiler[];   // cargados junto al cliente en la UI
}

// ─── PAGO ───────────────────────────────────────────────────
export interface Pago {
  id: string;
  clienteId: string;
  placa: string;
  monto: number;
  fechaPago: string;        // ISO date string
  registradoPor: string;    // email del usuario que confirmó
  clienteNombre: string;    // denormalizado para mostrar en reportes sin join
  // Los pagos anteriores a diciembre de 2026 no tienen los campos siguientes
  vencimiento?: string;     // ISO date string del cobro que cubre
  periodo?: PeriodoCobro;
  medioPago?: MedioPago;
  referencia?: string;
  operacionId?: string;     // igual en todos los pagos confirmados juntos
  // Solo en pagos anulados: no suman en ningún total
  anulado?: boolean;
  anuladoEn?: string;       // ISO date string
  anuladoPor?: string;
  motivoAnulacion?: string;
}

/** Un registro del historial de cambios (colección /cambio) */
export interface Cambio {
  id: string;
  entidad: 'alquiler' | 'cliente';
  entidadId: string;
  clienteId: string;
  accion: 'editar' | 'suspender' | 'reactivar' | 'eliminar' | 'archivar' | 'restaurar';
  antes: Record<string, unknown>;
  despues: Record<string, unknown>;
  usuario: string;
  fecha: string;            // ISO date string
  hora: string;             // 'HH:MM'
}

export type MedioPago = 'efectivo' | 'sinpe' | 'transferencia' | 'otro';

/** Un vehículo dentro de una confirmación de pago */
export interface PagoItem {
  placa: string;
  monto: number;            // por periodo, tal como se mostró en pantalla
  proximoPago: string;      // ISO, tal como se mostró en pantalla
  periodos: number;         // cuántos vencimientos seguidos se pagan
}

export interface PagoSolicitud {
  items: PagoItem[];
  medioPago: MedioPago;
  referencia: string;
}

// ─── USUARIO (colección /usuario en Firestore) ──────────────
export interface Usuario {
  email: string;    // doc ID en Firestore
  nombre: string;   // nombre real del administrador
  usuario: string;  // nombre de usuario para mostrar
}

// ─── FORM TYPES (para formularios de creación) ──────────────
export interface AlquilerInput {
  placa: string;
  tipoVehiculo: TipoVehiculo;
  tipoContrato: TipoContrato;
  periodo: PeriodoCobro;
  monto: number;
  fechaPrimerPago: string;  // ISO date string seleccionado por el usuario
}

export interface ClienteInput {
  nombre: string;
  cedula: string;
  telefono: string;
  correo: string;
  alquileres: AlquilerInput[];
}

// ─── UI HELPER TYPES ─────────────────────────────────────────
export type ToastType = 'success' | 'error' | 'warn';

export interface ToastItem {
  id: number;
  msg: string;
  type: ToastType;
}

/** Cliente enriquecido con campos calculados para el dashboard */
export interface ClienteRow extends Cliente {
  urgente: Alquiler | null;         // el activo más urgente; null si no tiene activos
  estadoCobro: EstadoCobro | null;  // el de `urgente`
  montos: { periodo: PeriodoCobro; monto: number }[];
}