/**
 * SERVICIO: cambioService
 * =======================
 * Historial de cambios de alquileres y clientes: quién, cuándo, y el valor
 * anterior y nuevo. Se escribe en la misma transacción que el cambio, así que
 * no puede haber uno sin el otro. Los registros no se editan ni se borran.
 *
 * COLECCIÓN: /cambio/{autoId}
 */

import {
  collection, doc, getDocs, orderBy, query, serverTimestamp, type Timestamp, type Transaction,
} from 'firebase/firestore';
import { db } from './firebase';
import { fechaISO } from '../utils/DateUtils';
import type { Cambio } from '../models/Types';

export type AccionCambio = Cambio['accion'];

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

/** Todo el historial, del más reciente al más antiguo. */
export async function obtenerCambios(): Promise<Cambio[]> {
  const snapshot = await getDocs(query(collection(db, 'cambio'), orderBy('fecha', 'desc')));
  return snapshot.docs.map((d) => {
    const { fecha, ...datos } = d.data() as CambioInput & { fecha: Timestamp };
    const cuando = fecha.toDate();
    return {
      id: d.id,
      ...datos,
      fecha: fechaISO(cuando),
      hora: `${String(cuando.getHours()).padStart(2, '0')}:${String(cuando.getMinutes()).padStart(2, '0')}`,
    };
  });
}
