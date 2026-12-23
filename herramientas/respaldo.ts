/**
 * RESPALDO LOCAL (solo lectura)
 * =============================
 * Se abre con `npm run respaldo`. No forma parte de la app publicada: Vite solo
 * compila index.html.
 *
 * Las fechas se guardan como { __tipo: 'timestamp', seconds, nanoseconds } para
 * poder restaurarlas sin perder precisión.
 */
import { collection, getCountFromServer, getDocsFromServer, Timestamp } from 'firebase/firestore';
import { db } from '../src/services/firebase';
import { onAuthChange, signInWithGoogle } from '../src/services/authService';
import { fechaISO } from '../src/utils/DateUtils';

const COLECCIONES = ['cliente', 'alquiler', 'pago', 'cambio'];

const boton  = document.querySelector<HTMLButtonElement>('#accion')!;
const estado = document.querySelector<HTMLDivElement>('#estado')!;

function mostrar(texto: string, esError = false) {
  estado.textContent = texto;
  estado.className = esError ? 'error' : '';
}

/** Convierte un valor de Firestore a JSON. Falla si no sabe representarlo. */
function serializar(valor: unknown, ruta: string): unknown {
  if (valor === null || ['string', 'number', 'boolean'].includes(typeof valor)) return valor;
  if (valor instanceof Timestamp) {
    return { __tipo: 'timestamp', seconds: valor.seconds, nanoseconds: valor.nanoseconds };
  }
  if (Array.isArray(valor)) return valor.map((v, i) => serializar(v, `${ruta}[${i}]`));
  if (typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(valor).map(([k, v]) => [k, serializar(v, `${ruta}.${k}`)])
    );
  }
  throw new Error(`Tipo de dato no previsto en ${ruta}`);
}

async function generar() {
  const colecciones: Record<string, Record<string, unknown>> = {};
  const totales: Record<string, number> = {};

  for (const nombre of COLECCIONES) {
    mostrar(`Leyendo ${nombre}…`);
    const ref  = collection(db, nombre);
    const docs = (await getDocsFromServer(ref)).docs;
    const esperados = (await getCountFromServer(ref)).data().count;
    if (docs.length !== esperados) {
      throw new Error(`${nombre}: se leyeron ${docs.length} de ${esperados}. Intentá de nuevo.`);
    }
    colecciones[nombre] = Object.fromEntries(
      docs.map((d) => [d.id, serializar(d.data(), `${nombre}/${d.id}`)])
    );
    totales[nombre] = docs.length;
  }

  const ahora   = new Date();
  const hora    = `${String(ahora.getHours()).padStart(2, '0')}${String(ahora.getMinutes()).padStart(2, '0')}`;
  const archivo = `respaldo-parqueo_${fechaISO(ahora)}_${hora}.json`;
  const texto   = JSON.stringify(
    { formato: 1, creado: ahora.toISOString(), totales, colecciones }, null, 2
  );

  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
  enlace.download = archivo;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60_000);

  mostrar(
    `Respaldo generado: ${archivo}\n` +
    `${totales.cliente} clientes, ${totales.alquiler} alquileres, ${totales.pago} pagos y ${totales.cambio} cambios.\n` +
    'Confirmá que el archivo esté en tu carpeta de descargas. Tiene datos personales: guardalo en un lugar privado.'
  );
}

let conSesion = false;

onAuthChange((user) => {
  conSesion = !!user;
  boton.disabled = false;
  boton.textContent = user ? 'Descargar respaldo' : 'Iniciar sesión con Google';
  mostrar(user ? `Sesión: ${user.email}` : '');
});

boton.addEventListener('click', async () => {
  boton.disabled = true;
  try {
    await (conSesion ? generar() : signInWithGoogle());
  } catch (err) {
    console.error(err);
    const code = (err as { code?: string }).code;
    mostrar(
      code === 'permission-denied'
        ? 'Esta cuenta no tiene permiso para leer los datos.'
        : `No se pudo completar: ${(err as Error).message}`,
      true
    );
  } finally {
    boton.disabled = false;
  }
});
