/**
 * Corre las pruebas con `npm test`. Vite compila el código real de src/, pero
 * con la base de datos simulada, y Node ejecuta el resultado.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url));
const salida = ruta('../node_modules/.cache/pruebas');
const archivos = readdirSync(ruta('.')).filter((f) => f.endsWith('.test.mjs'));

await build({
  configFile: false,
  root: ruta('..'),
  logLevel: 'error',
  resolve: {
    alias: [
      { find: 'firebase/firestore', replacement: ruta('./firestoreSimulado.mjs') },
      { find: /^\.\/firebase$/, replacement: ruta('./firebaseSimulado.mjs') },
      { find: '@app', replacement: ruta('../src') },
    ],
  },
  ssr: { noExternal: true },
  build: {
    ssr: true,
    outDir: salida,
    emptyOutDir: true,
    copyPublicDir: false,
    minify: false,
    rollupOptions: { input: archivos.map((f) => ruta(`./${f}`)) },
  },
});

const { status } = spawnSync(
  process.execPath,
  ['--test', ...readdirSync(salida).filter((f) => f.includes('.test')).map((f) => `${salida}/${f}`)],
  { stdio: 'inherit', env: { ...process.env, TZ: 'America/Costa_Rica' } }
);
process.exit(status ?? 1);
