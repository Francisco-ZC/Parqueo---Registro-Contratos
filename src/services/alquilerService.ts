/**
 * SERVICIO: alquilerService
 * =========================
 * El avance de la fecha de cobro al pagar está en pagoService → registrarPagos().
 *
 * COLECCIÓN: /alquiler/{placa}
 */

import {
  collection, doc, runTransaction, getDoc, getDocs,
  updateDoc, deleteDoc, query, where, orderBy,
  type DocumentSnapshot, type QueryDocumentSnapshot, type Timestamp, type Transaction,
} from 'firebase/firestore';
import { db } from './firebase';
import type { Alquiler, AlquilerInput } from '../models/Alquiler';
import { ErrorNegocio } from './errores';

const COLECCION = 'alquiler';

function snapshotAAlquiler(s: DocumentSnapshot | QueryDocumentSnapshot): Alquiler {
  return { placa: s.id, ...(s.data() as Omit<Alquiler, 'placa'>) };
}

// ─── CREATE ───────────────────────────────────────────────────
/** La placa es el ID del documento: siempre sin espacios sobrantes y en mayúscula. */
export function normalizarPlaca(placa: string): string {
  return placa.trim().toUpperCase();
}

/**
 * Agrega la creación de varios alquileres a una transacción. Rechaza las placas
 * que ya existen: escribir encima borraría el alquiler de otro cliente.
 * Debe llamarse antes de cualquier escritura de la transacción.
 */
export async function crearAlquileresEnTx(
  tx: Transaction,
  inputs: AlquilerInput[]
): Promise<void> {
  const placas = inputs.map((i) => normalizarPlaca(i.placa));

  placas.forEach((placa, n) => {
    if (!placa || placa.includes('/')) {
      throw new ErrorNegocio('Escribí una placa válida, sin el símbolo "/".');
    }
    if (placas.indexOf(placa) !== n) {
      throw new ErrorNegocio(`La placa ${placa} está repetida.`);
    }
    if (!(inputs[n].monto > 0)) {
      throw new ErrorNegocio(`El monto de ${placa} debe ser mayor que cero.`);
    }
  });

  const refs  = placas.map((placa) => doc(db, COLECCION, placa));
  const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));

  snaps.forEach((snap, n) => {
    if (snap.exists()) {
      throw new ErrorNegocio(
        `La placa ${placas[n]} ya está registrada en otro alquiler, activo o suspendido.`
      );
    }
  });

  inputs.forEach((input, n) => {
    const { fechaPrimerPago } = input;
    const datos: Omit<Alquiler, 'placa'> = {
      clienteId:       input.clienteId,
      tipoVehiculo:    input.tipoVehiculo,
      tipoContrato:    input.tipoContrato,
      periodo:         input.periodo,
      monto:           input.monto,
      proximoPago:     fechaPrimerPago,
      ultimaFechaPago: fechaPrimerPago,
      estado:          'activo',
    };
    tx.set(refs[n], datos);
  });
}

export async function crearAlquiler(input: AlquilerInput): Promise<void> {
  await runTransaction(db, (tx) => crearAlquileresEnTx(tx, [input]));
}

// ─── READ: uno ────────────────────────────────────────────────
export async function obtenerAlquilerPorPlaca(placa: string): Promise<Alquiler | null> {
  const snapshot = await getDoc(doc(db, COLECCION, placa));
  if (!snapshot.exists()) return null;
  return snapshotAAlquiler(snapshot);
}

// ─── READ: por cliente ────────────────────────────────────────
export async function obtenerAlquileresPorCliente(clienteId: string): Promise<Alquiler[]> {
  const q = query(collection(db, COLECCION), where('clienteId', '==', clienteId));
  const snapshot = await getDocs(q);
  return snapshot.docs
    .map(snapshotAAlquiler)
    .sort((a, b) => a.proximoPago.toMillis() - b.proximoPago.toMillis());
}

// ─── READ: activos (dashboard) ────────────────────────────────
export async function obtenerAlquileresActivos(): Promise<Alquiler[]> {
  const q = query(
    collection(db, COLECCION),
    where('estado', '==', 'activo'),
    orderBy('proximoPago', 'asc')
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(snapshotAAlquiler);
}

// ─── UPDATE ───────────────────────────────────────────────────
export async function actualizarAlquiler(
  placa: string,
  cambios: Partial<Omit<Alquiler, 'placa' | 'clienteId'>>
): Promise<void> {
  await updateDoc(doc(db, COLECCION, placa), cambios);
}

// ─── SUSPENDER / REACTIVAR ────────────────────────────────────
export async function suspenderAlquiler(placa: string): Promise<void> {
  await updateDoc(doc(db, COLECCION, placa), { estado: 'suspendido' });
}

/**
 * Exige la nueva fecha de cobro: con la anterior, el alquiler aparecería vencido
 * por todo el tiempo que estuvo suspendido.
 */
export async function reactivarAlquiler(placa: string, proximoPago: Timestamp): Promise<void> {
  const ref = doc(db, COLECCION, placa);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ErrorNegocio(`El alquiler ${placa} ya no existe.`);
    if (snap.data().estado !== 'suspendido') {
      throw new ErrorNegocio(`El alquiler ${placa} ya estaba activo. Revisá los datos.`);
    }
    tx.update(ref, { estado: 'activo', proximoPago });
  });
}

// ─── DELETE ───────────────────────────────────────────────────
export async function eliminarAlquiler(placa: string): Promise<void> {
  await deleteDoc(doc(db, COLECCION, placa));
}