import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DB, control, escribir } from 'firebase/firestore'; // la base simulada
import { suspenderAlquiler } from '@app/services/alquilerService';
import { obtenerCambios } from '@app/services/cambioService';
import { fechaISO, isoATimestamp } from '@app/utils/DateUtils';
import {
  aniosConPagos, anulacionesYCambios, cierreDeCaja, contratosVigentes, detalleCambio, ingresosHistoricos,
} from '@app/utils/ReportesGestion';

const HOY = '2026-12-22';
const alq = (placa, periodo, monto, extra = {}) => ({
  placa, clienteId: 'ana', tipoVehiculo: 'moto', tipoContrato: 'ambos', periodo, monto, proximoPago: '2026-12-31', estado: 'activo', ...extra,
});
const clientes = [{
  id: 'ana', nombre: 'Ana', createdAt: null, archivado: false,
  alquileres: [
    alq('NUEVA', 'semanal', 3000, { placasAnteriores: ['VIEJA'] }), alq('MEN', 'mensual', 15000, { tipoVehiculo: 'liviano' }),
    alq('SUS', 'mensual', 9000, { estado: 'suspendido' }),
  ],
}];
let n = 0;
const pago = (placa, monto, fechaPago, extra = {}) => ({
  id: `g${++n}`, clienteId: 'ana', clienteNombre: 'Ana', placa, monto, fechaPago, registradoPor: 'uno@example.com', ...extra,
});
const pagos = [
  pago('VIEJA', 1000, '2025-11-05'),
  pago('VIEJA', 1500, '2026-11-05'),
  pago('MEN', 15000, '2026-12-22', { medioPago: 'efectivo' }),
  pago('NUEVA', 3000, '2026-12-22', { medioPago: 'sinpe', registradoPor: 'dos@example.com' }),
  pago('NUEVA', 3000, '2026-12-22', { medioPago: 'sinpe', anulado: true, anuladoEn: '2026-12-22', anuladoPor: 'uno@example.com', motivoAnulacion: 'doble' }),
  pago('BORRADA', 700, '2026-12-20', { anulado: true, anuladoEn: '2026-12-22', motivoAnulacion: 'error' }),
  pago('BORRADA', 500, '2026-10-01'),
];
const valor = (r, titulo) => r.resumen.find((x) => x.titulo === titulo)?.valor;
const tabla = (r, titulo) => r.tablas.find((t) => t.titulo === titulo);
const suma = (t) => t.filas.reduce((s, f) => s + f.at(-1), 0);

beforeEach(() => { DB.clear(); control.fallo = null; });

test('cierre de caja: medios, personas y lista suman el total, sin anulados', () => {
  const r = cierreDeCaja(pagos, HOY, HOY);
  assert.equal(valor(r, 'Total registrado'), 18000);
  assert.equal(valor(r, 'Efectivo') + valor(r, 'SINPE Móvil'), 18000);
  assert.equal(suma(tabla(r, 'Por persona que registró')), 18000);
  assert.equal(suma(tabla(r, 'Pagos del cierre')), 18000);
});

test('cierre de caja: avisa si ese día se anuló un pago de otro día', () => {
  assert.match(cierreDeCaja(pagos, HOY, HOY).notas[1], /se anuló 1 pago de otros días por ₡700/);
  assert.equal(cierreDeCaja(pagos, '2026-12-20', HOY).notas.length, 1);
});

test('contratos: los suspendidos se listan pero no suman', () => {
  const r = contratosVigentes(clientes, HOY);
  assert.deepEqual([valor(r, 'Activos'), valor(r, 'Suspendidos')], [2, 1]);
  assert.equal(valor(r, 'Monto semanal'), 3000);
  assert.equal(valor(r, 'Monto mensual'), 15000);
  assert.equal(valor(r, 'Ingreso mensual estimado'), 28000); // 3000 × 52 / 12 + 15000
  assert.equal(r.tablas[0].filas.length, 3);
  assert.equal(r.tablas[0].filas[0][4], 'Ambos'); // sin íconos, para el PDF
});

test('ingresos: doce meses que terminan en el actual, y todo suma igual', () => {
  const r = ingresosHistoricos(clientes, pagos, null, HOY);
  assert.equal(r.grafico.puntos.length, 12);
  assert.equal(r.grafico.puntos[0].etiqueta, 'enero de 2026');
  assert.equal(valor(r, 'Total recibido'), 20000);
  assert.equal(r.grafico.puntos.reduce((s, p) => s + p.valor, 0), 20000);
  for (const t of r.tablas) assert.equal(suma(t), 20000);
  assert.equal(valor(r, 'Promedio por mes'), 1000); // octubre y noviembre; diciembre no termina
});

test('ingresos: compara con el año anterior solo en meses terminados', () => {
  const filas = tabla(ingresosHistoricos(clientes, pagos, null, HOY), 'Por mes').filas;
  assert.deepEqual(filas[10].slice(2), [1000, 0.5, 1500]);
  assert.equal(filas[11][3], null);
});

test('ingresos: una placa corregida conserva su tipo, y una eliminada no se inventa', () => {
  const t = tabla(ingresosHistoricos(clientes, pagos, 2026, HOY), 'Por tipo de vehículo');
  assert.deepEqual(t.filas, [['Liviano', 1, 15000], ['Moto', 2, 4500], ['Sin identificar', 1, 500]]);
  assert.deepEqual(aniosConPagos(pagos), [2026, 2025]);
});

test('ingresos de un año: no muestra meses futuros', () => {
  assert.equal(ingresosHistoricos(clientes, pagos, 2026, '2026-03-15').grafico.puntos.length, 3);
  assert.equal(ingresosHistoricos(clientes, pagos, 2025, HOY).grafico.puntos.length, 12);
});

test('detalle de un cambio en palabras', () => {
  assert.match(detalleCambio({
    accion: 'editar', antes: { tipoVehiculo: 'moto', monto: 1 }, despues: { tipoVehiculo: 'liviano', monto: 2 },
  }), /^Vehículo: de Moto a Liviano; Monto: de ₡1 a ₡2$/);
  assert.equal(detalleCambio({ accion: 'archivar', antes: { archivado: false }, despues: { archivado: true } }), '');
});

test('anulaciones y cambios: por fecha de anulación, con el nombre del cliente eliminado', () => {
  const cambio = (extra) => ({
    id: 'x', entidad: 'cliente', entidadId: 'z', clienteId: 'z', accion: 'eliminar', antes: { nombre: 'Zoe' }, despues: {},
    usuario: 'uno@example.com', fecha: HOY, hora: '10:00', ...extra,
  });
  const r = anulacionesYCambios(clientes, pagos, [cambio(), cambio({ fecha: '2026-12-01' })], HOY, HOY);
  assert.equal(valor(r, 'Monto anulado'), 3700);
  assert.equal(suma(tabla(r, 'Pagos anulados')), 3700);
  assert.equal(valor(r, 'Cambios'), 1);
  assert.equal(tabla(r, 'Cambios').filas[0][2], 'Zoe');
});

test('lee lo que guarda un cambio real', async () => {
  const f = isoATimestamp('2026-12-20');
  escribir('alquiler/AAA', {
    clienteId: 'ana', tipoVehiculo: 'moto', tipoContrato: 'diurno', periodo: 'semanal', monto: 1, proximoPago: f, ultimaFechaPago: f, estado: 'activo',
  });
  await suspenderAlquiler('AAA', 'uno@example.com');
  const [c] = await obtenerCambios();
  assert.deepEqual([c.accion, c.entidadId, c.usuario], ['suspender', 'AAA', 'uno@example.com']);
  assert.equal(c.fecha, fechaISO(new Date()));
  assert.match(c.hora, /^\d\d:\d\d$/);
  assert.match(detalleCambio(c), /Próximo cobro al suspender: 20 dic 2026/);
});
