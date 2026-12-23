/**
 * SERVICIO: pagoService
 * =====================
 * Operaciones de Firestore para la colección /pago.
 *
 * Los pagos se crean solo con registrarPagos(), que también avanza la fecha
 * de cobro del alquiler en la misma transacción.
 *
 * COLECCIÓN: /pago/{autoId}
 */

import {
  collection,
  getDoc,
  getDocs,
  doc,
  query,
  where,
  orderBy,
  serverTimestamp,
  runTransaction,
  DocumentSnapshot,
  QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "./firebase";
import { ErrorNegocio } from "./errores";
import { calcularProximaFechaTimestamp, fechaISO, isoATimestamp } from "../utils/DateUtils";
import { fechaTrasAnular } from "../utils/Calculos";
import type { Pago } from "../models/Pago";
import type { Alquiler } from "../models/Alquiler";
import type { PagoSolicitud } from "../models/Types";

const COLECCION = "pago";

function snapshotAPago(
  snapshot: DocumentSnapshot | QueryDocumentSnapshot
): Pago {
  return {
    id: snapshot.id,
    ...(snapshot.data() as Omit<Pago, "id">),
  };
}

// ─── CREATE ───────────────────────────────────────────────────
export interface RegistrarPagosInput extends PagoSolicitud {
  clienteId: string;
  clienteNombre: string;
  registradoPor: string;
}

/**
 * Única forma de registrar pagos. En UNA transacción crea un documento /pago
 * por cada periodo cubierto y avanza `proximoPago` de cada alquiler: se guarda
 * todo o no se guarda nada.
 *
 * CONTRA PAGOS DOBLES: cada item trae el `proximoPago` que el usuario vio. Si
 * en la base ya es otro, alguien pagó antes y se rechaza todo. Si dos
 * confirmaciones llegan a la vez, Firestore repite la segunda con los datos
 * nuevos y también termina rechazada.
 */
export async function registrarPagos(input: RegistrarPagosInput): Promise<void> {
  const { items, clienteId, clienteNombre, registradoPor, medioPago } = input;
  const referencia = input.referencia.trim();

  if (items.length === 0) throw new ErrorNegocio("Escogé al menos un vehículo.");
  if (new Set(items.map((i) => i.placa)).size !== items.length) {
    throw new ErrorNegocio("Hay una placa repetida en el pago.");
  }
  if (items.some((i) => !Number.isInteger(i.periodos) || i.periodos < 1)) {
    throw new ErrorNegocio("La cantidad de periodos no es válida.");
  }

  const operacionId = doc(collection(db, COLECCION)).id;

  await runTransaction(db, async (tx) => {
    // Firestore exige hacer todas las lecturas antes de la primera escritura
    const snaps = await Promise.all(
      items.map((i) => tx.get(doc(db, "alquiler", i.placa)))
    );

    snaps.forEach((snap, n) => {
      const item = items[n];
      if (!snap.exists()) {
        throw new ErrorNegocio(`El alquiler ${item.placa} ya no existe.`);
      }
      const alquiler = snap.data() as Omit<Alquiler, "placa">;

      if (alquiler.clienteId !== clienteId || alquiler.estado !== "activo") {
        throw new ErrorNegocio(`El alquiler ${item.placa} ya no está activo para este cliente.`);
      }
      if (fechaISO(alquiler.proximoPago.toDate()) !== item.proximoPago) {
        throw new ErrorNegocio(
          `La fecha de cobro de ${item.placa} cambió: puede que este pago ya se haya registrado. Revisá los datos antes de intentar de nuevo.`
        );
      }
      if (alquiler.monto !== item.monto) {
        throw new ErrorNegocio(`El monto de ${item.placa} cambió. Revisá los datos antes de intentar de nuevo.`);
      }

      let vencimiento = alquiler.proximoPago;
      let ultimoCubierto = vencimiento;
      for (let i = 0; i < item.periodos; i++) {
        tx.set(doc(collection(db, COLECCION)), {
          clienteId,
          clienteNombre,
          placa: item.placa,
          monto: alquiler.monto,
          periodo: alquiler.periodo,
          vencimiento,
          medioPago,
          ...(referencia ? { referencia } : {}),
          operacionId,
          registradoPor,
          fechaPago: serverTimestamp(),
        });
        ultimoCubierto = vencimiento;
        vencimiento = calcularProximaFechaTimestamp(vencimiento, alquiler.periodo);
      }

      tx.update(snap.ref, {
        ultimaFechaPago: ultimoCubierto,
        proximoPago: vencimiento,
      });
    });
  });
}

// ─── READ: uno por ID ─────────────────────────────────────────
export async function obtenerPagoPorId(id: string): Promise<Pago | null> {
  const docRef = doc(db, COLECCION, id);
  const snapshot = await getDoc(docRef);
  if (!snapshot.exists()) return null;
  return snapshotAPago(snapshot);
}

// ─── READ: todos (para Reportes) ──────────────────────────────
export async function obtenerTodosLosPagos(): Promise<Pago[]> {
  const ref = collection(db, COLECCION);
  const q = query(ref, orderBy("fechaPago", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(snapshotAPago);
}

// ─── READ: por cliente ────────────────────────────────────────
export async function obtenerPagosPorCliente(
  clienteId: string
): Promise<Pago[]> {
  const ref = collection(db, COLECCION);
  const q = query(
    ref,
    where("clienteId", "==", clienteId),
    orderBy("fechaPago", "desc")
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(snapshotAPago);
}

// ─── READ: por placa ──────────────────────────────────────────
export async function obtenerPagosPorPlaca(placa: string): Promise<Pago[]> {
  const ref = collection(db, COLECCION);
  const q = query(
    ref,
    where("placa", "==", placa),
    orderBy("fechaPago", "desc")
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(snapshotAPago);
}

// ─── READ: último pago de una placa (auditoría) ───────────────
export async function obtenerUltimoPagoPorPlaca(
  placa: string
): Promise<Pago | null> {
  const ref = collection(db, COLECCION);
  const q = query(
    ref,
    where("placa", "==", placa),
    orderBy("fechaPago", "desc")
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return null;
  return snapshotAPago(snapshot.docs[0]);
}

// ─── ANULAR ───────────────────────────────────────────────────
export interface AnularPagosInput {
  pagoIds: string[];
  /** Alquiler cuya fecha puede retroceder, o null si ya no existe o está suspendido */
  alquiler: { placa: string; proximoPago: string } | null;
  motivo: string;
  usuario: string;
}

/**
 * Anula pagos sin borrarlos y, si eran los últimos cobros cubiertos, devuelve
 * la fecha de cobro del alquiler. Todo en una transacción.
 */
export async function anularPagos(input: AnularPagosInput): Promise<void> {
  const { pagoIds, alquiler, usuario } = input;
  const motivo = input.motivo.trim();
  if (pagoIds.length === 0) throw new ErrorNegocio("No hay pagos para anular.");
  if (motivo.length < 3) throw new ErrorNegocio("Escribí el motivo de la anulación.");

  await runTransaction(db, async (tx) => {
    const snaps = await Promise.all(pagoIds.map((id) => tx.get(doc(db, COLECCION, id))));
    const alquilerSnap = alquiler ? await tx.get(doc(db, "alquiler", alquiler.placa)) : null;

    const pagos = snaps.map((snap) => {
      if (!snap.exists()) throw new ErrorNegocio("El pago ya no existe.");
      const pago = snap.data() as Omit<Pago, "id">;
      if (pago.anulado) throw new ErrorNegocio("Este pago ya estaba anulado.");
      return pago;
    });

    if (alquiler && alquilerSnap) {
      const actual = alquilerSnap.data() as Omit<Alquiler, "placa"> | undefined;
      if (
        !actual || actual.estado !== "activo" ||
        pagos.some((p) => p.clienteId !== actual.clienteId) ||
        fechaISO(actual.proximoPago.toDate()) !== alquiler.proximoPago
      ) {
        throw new ErrorNegocio(
          `El alquiler ${alquiler.placa} cambió. Revisá los datos antes de intentar de nuevo.`
        );
      }
      const fecha = fechaTrasAnular(
        alquiler.proximoPago,
        pagos.map(({ vencimiento, periodo }) => ({
          vencimiento: vencimiento && fechaISO(vencimiento.toDate()),
          periodo,
        }))
      );
      if (fecha !== alquiler.proximoPago) {
        tx.update(alquilerSnap.ref, { proximoPago: isoATimestamp(fecha) });
      }
    }

    snaps.forEach((snap) => tx.update(snap.ref, {
      anulado: true,
      anuladoEn: serverTimestamp(),
      anuladoPor: usuario,
      motivoAnulacion: motivo,
    }));
  });
}
