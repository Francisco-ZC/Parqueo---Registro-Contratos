/**
 * SERVICIO: alquilerService
 * =========================
 * El avance de la fecha de cobro al pagar está en pagoService → registrarPagos().
 *
 * COLECCIÓN: /alquiler/{placa}
 */

import {
  collection, doc, runTransaction, getDoc, getDocs,
  query, where, orderBy,
  type DocumentSnapshot, type QueryDocumentSnapshot, type Transaction,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  Alquiler, AlquilerInput, EstadoAlquiler, PeriodoCobro, TipoContrato, TipoVehiculo,
} from '../models/Alquiler';
import { fechaISO, isoATimestamp } from '../utils/DateUtils';
import { registrarCambioEnTx } from './cambioService';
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

// ─── EDITAR ───────────────────────────────────────────────────
export interface AlquilerCambios {
  placa: string;
  tipoVehiculo: TipoVehiculo;
  tipoContrato: TipoContrato;
  periodo: PeriodoCobro;
  monto: number;
  proximoPago: string; // ISO
}

/**
 * Guarda los campos que cambiaron respecto a `visto` (lo que el usuario tenía
 * en pantalla). La placa es el ID del documento: corregirla crea el alquiler con
 * la placa nueva y borra el anterior, en la misma transacción.
 */
export async function editarAlquiler(
  visto: AlquilerCambios,
  form: AlquilerCambios,
  usuario: string
): Promise<void> {
  const placaNueva = normalizarPlaca(form.placa);
  if (!placaNueva || placaNueva.includes('/')) {
    throw new ErrorNegocio('Escribí una placa válida, sin el símbolo "/".');
  }
  if (!(form.monto > 0)) throw new ErrorNegocio('El monto debe ser mayor que cero.');
  if (!form.proximoPago) throw new ErrorNegocio('Falta la próxima fecha de cobro.');

  const nuevo   = { ...form, placa: placaNueva };
  const campos  = (Object.keys(nuevo) as (keyof AlquilerCambios)[]).filter((k) => nuevo[k] !== visto[k]);
  if (campos.length === 0) return;
  const elegir  = (de: AlquilerCambios) => Object.fromEntries(campos.map((k) => [k, de[k]]));
  const datos: Record<string, unknown> = elegir(nuevo);
  delete datos.placa; // es el ID del documento, no un campo
  if (datos.proximoPago) datos.proximoPago = isoATimestamp(nuevo.proximoPago);

  const ref      = doc(db, COLECCION, visto.placa);
  const refNueva = doc(db, COLECCION, placaNueva);
  const cambiaPlaca = placaNueva !== visto.placa;

  await runTransaction(db, async (tx) => {
    const snap     = await tx.get(ref);
    const ocupada  = cambiaPlaca && (await tx.get(refNueva)).exists();
    if (!snap.exists()) throw new ErrorNegocio(`El alquiler ${visto.placa} ya no existe.`);
    if (ocupada) {
      throw new ErrorNegocio(`La placa ${placaNueva} ya está registrada en otro alquiler, activo o suspendido.`);
    }
    const actual = snap.data() as Omit<Alquiler, 'placa'>;
    if (
      actual.monto !== visto.monto || actual.periodo !== visto.periodo ||
      fechaISO(actual.proximoPago.toDate()) !== visto.proximoPago
    ) {
      throw new ErrorNegocio(
        `El alquiler ${visto.placa} cambió mientras lo editabas. Cerrá y revisá los datos antes de intentar de nuevo.`
      );
    }

    if (cambiaPlaca) {
      const anteriores = [...(actual.placasAnteriores ?? []), visto.placa].filter((p) => p !== placaNueva);
      tx.set(refNueva, { ...actual, ...datos, placasAnteriores: anteriores });
      tx.delete(ref);
    } else {
      tx.update(ref, datos);
    }
    registrarCambioEnTx(tx, {
      entidad: 'alquiler', entidadId: placaNueva, clienteId: actual.clienteId,
      accion: 'editar', antes: elegir(visto), despues: elegir(nuevo), usuario,
    });
  });
}

// ─── SUSPENDER / REACTIVAR ────────────────────────────────────
async function leerParaCambiar(tx: Transaction, placa: string, estado?: EstadoAlquiler) {
  const ref  = doc(db, COLECCION, placa);
  const snap = await tx.get(ref);
  if (!snap.exists()) throw new ErrorNegocio(`El alquiler ${placa} ya no existe.`);
  const actual = snap.data() as Omit<Alquiler, 'placa'>;
  if (estado && actual.estado !== estado) {
    throw new ErrorNegocio(`El alquiler ${placa} ya estaba ${actual.estado}. Revisá los datos.`);
  }
  return { ref, actual, fecha: fechaISO(actual.proximoPago.toDate()) };
}

export async function suspenderAlquiler(placa: string, usuario: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const { ref, actual, fecha } = await leerParaCambiar(tx, placa, 'activo');
    tx.update(ref, { estado: 'suspendido' });
    registrarCambioEnTx(tx, {
      entidad: 'alquiler', entidadId: placa, clienteId: actual.clienteId, accion: 'suspender',
      antes: { estado: 'activo', proximoPago: fecha }, despues: { estado: 'suspendido' }, usuario,
    });
  });
}

/**
 * Exige la nueva fecha de cobro: con la anterior, el alquiler aparecería vencido
 * por todo el tiempo que estuvo suspendido.
 */
export async function reactivarAlquiler(
  placa: string,
  proximoPago: string,
  usuario: string
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const { ref, actual, fecha } = await leerParaCambiar(tx, placa, 'suspendido');
    tx.update(ref, { estado: 'activo', proximoPago: isoATimestamp(proximoPago) });
    registrarCambioEnTx(tx, {
      entidad: 'alquiler', entidadId: placa, clienteId: actual.clienteId, accion: 'reactivar',
      antes: { estado: 'suspendido', proximoPago: fecha }, despues: { estado: 'activo', proximoPago }, usuario,
    });
  });
}

// ─── ELIMINAR ─────────────────────────────────────────────────
/** Los pagos del alquiler se conservan en el historial del cliente. */
export async function eliminarAlquiler(placa: string, usuario: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const { ref, actual, fecha } = await leerParaCambiar(tx, placa);
    const { tipoVehiculo, tipoContrato, periodo, monto, estado } = actual;
    tx.delete(ref);
    registrarCambioEnTx(tx, {
      entidad: 'alquiler', entidadId: placa, clienteId: actual.clienteId, accion: 'eliminar',
      antes: { tipoVehiculo, tipoContrato, periodo, monto, estado, proximoPago: fecha }, despues: {}, usuario,
    });
  });
}
