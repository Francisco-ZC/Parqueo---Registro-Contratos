/**
 * SERVICIO: cambioService
 * =======================
 * Historial de cambios de alquileres y clientes: quién, cuándo, y el valor
 * anterior y nuevo. Se escribe en la misma transacción que el cambio, así que
 * no puede haber uno sin el otro. Los registros no se editan ni se borran.
 *
 * COLECCIÓN: /cambio/{autoId}
 */

import { collection, doc, serverTimestamp, type Transaction } from 'firebase/firestore';
import { db } from './firebase';

export type AccionCambio =
  | 'editar' | 'suspender' | 'reactivar' | 'eliminar' | 'archivar' | 'restaurar';

export interface CambioInput {
  entidad: 'alquiler' | 'cliente';
  entidadId: string;
  clienteId: string;
  accion: AccionCambio;
  antes: Record<string, unknown>;
  despues: Record<string, unknown>;
  usuario: string; // email de quien hizo el cambio
}

export function registrarCambioEnTx(tx: Transaction, cambio: CambioInput): void {
  tx.set(doc(collection(db, 'cambio')), { ...cambio, fecha: serverTimestamp() });
}
