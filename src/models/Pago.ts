/**
 * MODELO: Pago
 * ============
 * Registro histórico de cada cobro confirmado. Lo único que puede cambiar es
 * su anulación.
 *
 * COLECCIÓN: /pago/{autoId}
 *
 * CAMBIO RESPECTO A LA VERSIÓN ANTERIOR:
 * Se agregó `clienteNombre` como campo denormalizado.
 *
 * Por qué denormalizar clienteNombre aquí:
 * La vista de Reportes necesita mostrar el nombre del cliente junto a cada pago.
 * Si no lo guardamos acá, tendríamos que hacer una query extra a /cliente por
 * cada pago para obtener el nombre — eso son N queries adicionales.
 * Guardándolo en el momento de crear el pago, Reportes carga con una sola query.
 * El tradeoff: si el nombre del cliente cambia, los pagos viejos mostrarán
 * el nombre anterior — aceptable para un sistema de historial contable.
 */

import { Timestamp } from "firebase/firestore";
import type { MedioPago, PeriodoCobro } from "./Types";

export interface Pago {
  id: string;               // ID auto-generado por Firestore
  clienteId: string;        // FK → cliente/{id}
  placa: string;            // FK → alquiler/{placa}
  monto: number;            // Snapshot del monto cobrado en ₡ CRC
  fechaPago: Timestamp;     // Timestamp del servidor al confirmar
  registradoPor: string;    // Email del admin que confirmó (de Firebase Auth)
  clienteNombre: string;    // Denormalizado desde cliente.nombre para reportes
  // Los pagos anteriores a diciembre de 2026 no tienen los campos siguientes
  vencimiento?: Timestamp;  // Fecha de cobro que cubre este pago
  periodo?: PeriodoCobro;   // Snapshot del periodo al pagar
  medioPago?: MedioPago;
  referencia?: string;      // Número de comprobante, si se anotó
  operacionId?: string;     // Agrupa los pagos confirmados juntos
  // Un pago nunca se borra: se anula y queda en el historial
  anulado?: true;
  anuladoEn?: Timestamp;
  anuladoPor?: string;
  motivoAnulacion?: string;
}

