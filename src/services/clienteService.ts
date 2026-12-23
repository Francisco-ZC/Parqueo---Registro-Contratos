/**
 * SERVICIO: clienteService
 * ========================
 * Todas las operaciones de Firestore relacionadas con la colección /clientes.
 *
 * COLECCIÓN: /clientes/{clienteId}
 *
 * Este es el único archivo del proyecto que debe importar funciones de Firestore
 * para operaciones sobre clientes. Los componentes de React llaman a estas
 * funciones — nunca hablan con Firestore directamente.
 */

import {
  collection,
  getDoc,
  getDocs,
  updateDoc,
  doc,
  serverTimestamp,
  runTransaction,
  query,
  orderBy,
  where,
  DocumentSnapshot,
  QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "./firebase";
import { crearAlquileresEnTx } from "./alquilerService";
import { registrarCambioEnTx } from "./cambioService";
import { ErrorNegocio } from "./errores";
import type { AlquilerInput } from "../models/Alquiler";
import type { Cliente, ClienteInput } from "../models/Cliente";

// Nombre de la colección — constante para evitar errores de tipeo.
const COLECCION = "cliente";

// ─────────────────────────────────────────────────────────────
// HELPER: Convierte un snapshot de Firestore → objeto Cliente
// ─────────────────────────────────────────────────────────────
/**
 * `snapshot.data()` devuelve los campos del documento.
 * `snapshot.id` devuelve el ID del documento.
 * Los combinamos en un objeto Cliente tipado.
 */
function snapshotACliente(
  snapshot: DocumentSnapshot | QueryDocumentSnapshot
): Cliente {
  return {
    id: snapshot.id,
    ...(snapshot.data() as Omit<Cliente, "id">),
  };
}

// ─────────────────────────────────────────────────────────────
// CREATE — Crear un nuevo cliente
// ─────────────────────────────────────────────────────────────
/**
 * Crea el cliente y sus alquileres en una sola transacción: si una placa ya
 * existe, tampoco se crea el cliente y se puede corregir sin duplicarlo.
 *
 * `serverTimestamp()` le pide al servidor de Firestore que registre
 * la hora exacta — más confiable que usar el reloj del navegador.
 */
export async function crearClienteConAlquileres(
  input: ClienteInput,
  alquileres: Omit<AlquilerInput, "clienteId">[]
): Promise<void> {
  const ref = doc(collection(db, COLECCION)); // ID generado, aún sin escribir

  await runTransaction(db, async (tx) => {
    await crearAlquileresEnTx(
      tx,
      alquileres.map((a) => ({ ...a, clienteId: ref.id }))
    );
    tx.set(ref, { ...input, creadoEn: serverTimestamp() });
  });
}

// ─────────────────────────────────────────────────────────────
// READ — Obtener un cliente por ID
// ─────────────────────────────────────────────────────────────
/**
 * Busca un documento específico en /clientes/{id}.
 * Devuelve null si no existe — el componente decide cómo manejarlo.
 */
export async function obtenerClientePorId(id: string): Promise<Cliente | null> {
  const docRef = doc(db, COLECCION, id);
  const snapshot = await getDoc(docRef);

  if (!snapshot.exists()) return null;
  return snapshotACliente(snapshot);
}

// ─────────────────────────────────────────────────────────────
// READ — Obtener todos los clientes
// ─────────────────────────────────────────────────────────────
/**
 * Devuelve todos los clientes ordenados por nombre de forma ascendente.
 *
 * `query()` + `orderBy()` le indica a Firestore que ordene los resultados
 * en el servidor antes de enviárnoslos — más eficiente que ordenar en JS.
 */
export async function obtenerTodosLosClientes(): Promise<Cliente[]> {
  const ref = collection(db, COLECCION);
  const q = query(ref, orderBy("nombre", "asc"));
  const snapshot = await getDocs(q);

  return snapshot.docs.map(snapshotACliente);
}

// ─────────────────────────────────────────────────────────────
// UPDATE — Actualizar los datos personales
// ─────────────────────────────────────────────────────────────
export async function actualizarCliente(
  id: string,
  cambios: Partial<ClienteInput>
): Promise<void> {
  await updateDoc(doc(db, COLECCION, id), cambios);
}

// ─────────────────────────────────────────────────────────────
// ARCHIVAR / RESTAURAR / ELIMINAR
// ─────────────────────────────────────────────────────────────
async function documentosDe(coleccion: "alquiler" | "pago", clienteId: string) {
  return (await getDocs(query(collection(db, coleccion), where("clienteId", "==", clienteId)))).docs;
}

/** Saca al cliente de la lista principal, sin tocar sus pagos. */
export async function archivarCliente(id: string, usuario: string): Promise<void> {
  const alquileres = await documentosDe("alquiler", id);
  if (alquileres.some((a) => a.data().estado === "activo")) {
    throw new ErrorNegocio("Suspendé o eliminá los alquileres activos antes de archivar al cliente.");
  }
  await cambiarArchivado(id, true, usuario);
}

export async function restaurarCliente(id: string, usuario: string): Promise<void> {
  await cambiarArchivado(id, false, usuario);
}

async function cambiarArchivado(id: string, archivado: boolean, usuario: string): Promise<void> {
  const ref = doc(db, COLECCION, id);
  await runTransaction(db, async (tx) => {
    if (!(await tx.get(ref)).exists()) throw new ErrorNegocio("El cliente ya no existe.");
    tx.update(ref, { archivado });
    registrarCambioEnTx(tx, {
      entidad: "cliente", entidadId: id, clienteId: id, accion: archivado ? "archivar" : "restaurar",
      antes: { archivado: !archivado }, despues: { archivado }, usuario,
    });
  });
}

/** Solo para clientes sin alquileres ni pagos, ni siquiera anulados. */
export async function eliminarCliente(id: string, usuario: string): Promise<void> {
  const [alquileres, pagos] = await Promise.all([
    documentosDe("alquiler", id),
    documentosDe("pago", id),
  ]);
  if (alquileres.length > 0 || pagos.length > 0) {
    throw new ErrorNegocio("Este cliente tiene alquileres o pagos. Archivalo para conservar su historial.");
  }
  const ref = doc(db, COLECCION, id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new ErrorNegocio("El cliente ya no existe.");
    tx.delete(ref);
    registrarCambioEnTx(tx, {
      entidad: "cliente", entidadId: id, clienteId: id, accion: "eliminar",
      antes: { nombre: snap.data().nombre }, despues: {}, usuario,
    });
  });
}
