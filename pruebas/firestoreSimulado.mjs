/**
 * Firestore en memoria para las pruebas: nunca se conecta a la base real.
 * Reproduce lo que importa para los pagos: las transacciones se repiten si otra
 * escritura cambió lo que leyeron, y exigen leer antes de escribir.
 */
export const DB = new Map(); // 'coleccion/id' → { version, data }
export const control = { fallo: null, intentos: 0, latencia: 2 };

const AHORA = { serverTimestamp: true };
let autoId = 0;

const esperar = () => new Promise((r) => setTimeout(r, control.latencia));
const idDe = (path) => path.slice(path.indexOf('/') + 1);
const version = (path) => DB.get(path)?.version ?? 0;

export class DocumentSnapshot {}
export class QueryDocumentSnapshot {}

export class Timestamp {
  constructor(fecha) { this.fecha = fecha; }
  static fromDate(fecha) { return new Timestamp(new Date(fecha)); }
  toDate() { return new Date(this.fecha); }
  toMillis() { return this.fecha.getTime(); }
}

export const getFirestore = () => ({});
export const serverTimestamp = () => AHORA;
export const collection = (_db, coleccion) => ({ coleccion });

export function doc(base, coleccion, id) {
  if (base?.coleccion) return doc(null, base.coleccion, `auto${++autoId}`);
  if (!id) throw new Error('El ID del documento está vacío');
  return { id, path: `${coleccion}/${id}` };
}

function snapshot(path, guardado) {
  return {
    id: idDe(path),
    ref: { id: idDe(path), path },
    exists: () => !!guardado,
    data: () => guardado && { ...guardado.data },
  };
}

/** Escritura directa, también para preparar datos en las pruebas. */
export function escribir(path, data, combinar = false) {
  const previo = DB.get(path);
  if (combinar && !previo) throw new Error(`No existe ${path}`);
  const nuevo = combinar ? { ...previo.data } : {};
  for (const [campo, valor] of Object.entries(data)) {
    if (valor === undefined) throw new Error(`Firestore no acepta undefined (${campo})`);
    nuevo[campo] = valor === AHORA ? Timestamp.fromDate(new Date()) : valor;
  }
  DB.set(path, { version: version(path) + 1, data: nuevo });
}

export async function getDoc(ref) { await esperar(); return snapshot(ref.path, DB.get(ref.path)); }
export async function updateDoc(ref, data) { await esperar(); escribir(ref.path, data, true); }
export async function deleteDoc(ref) { await esperar(); DB.delete(ref.path); }

export const where = (campo, _operador, valor) => ({ campo, valor });
export const orderBy = (orden, direccion) => ({ orden, direccion });
export const query = ({ coleccion }, ...filtros) => ({ coleccion, filtros });

export async function getDocs({ coleccion, filtros = [] }) {
  await esperar();
  let docs = [...DB]
    .filter(([path]) => path.startsWith(`${coleccion}/`))
    .map(([path, guardado]) => snapshot(path, guardado));
  for (const { campo, valor, orden, direccion } of filtros) {
    if (campo) {
      docs = docs.filter((d) => d.data()[campo] === valor);
    } else {
      const clave = (d) => { const v = d.data()[orden]; return v?.toMillis?.() ?? v; };
      const signo = direccion === 'desc' ? -1 : 1;
      docs.sort((a, b) => (clave(a) < clave(b) ? -signo : clave(a) > clave(b) ? signo : 0));
    }
  }
  return { docs, empty: docs.length === 0 };
}

export async function runTransaction(_db, fn) {
  for (let intento = 0; intento < 5; intento++) {
    control.intentos++;
    const leidos = new Map();
    const escrituras = [];
    const resultado = await fn({
      async get(ref) {
        if (escrituras.length) throw new Error('Lectura después de una escritura');
        await esperar();
        leidos.set(ref.path, version(ref.path));
        return snapshot(ref.path, DB.get(ref.path));
      },
      set: (ref, data) => { escrituras.push([ref.path, data, false]); },
      update: (ref, data) => { escrituras.push([ref.path, data, true]); },
      delete: (ref) => { escrituras.push([ref.path, null]); },
    });
    await esperar();
    if (control.fallo) {
      const code = control.fallo;
      control.fallo = null;
      throw Object.assign(new Error(code), { code });
    }
    if ([...leidos].some(([path, v]) => version(path) !== v)) continue;
    escrituras.forEach(([path, data, combinar]) => {
      if (data) escribir(path, data, combinar);
      else DB.delete(path);
    });
    return resultado;
  }
  throw Object.assign(new Error('aborted'), { code: 'aborted' });
}
