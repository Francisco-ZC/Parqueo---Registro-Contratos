import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoDeCuenta, reporteAtrasados, reporteHistorial, reporteProximos, resumenDelMes,
} from '@app/utils/Reportes';
import { formatCelda, hojasExcel } from '@app/utils/ExportarReporte';

const HOY = '2026-12-22'; // martes

const alq = (placa, periodo, monto, proximoPago, estado = 'activo') =>
  ({ placa, clienteId: 'x', tipoVehiculo: 'moto', tipoContrato: 'diurno', periodo, monto, proximoPago, estado });
const cli = (id, nombre, ...alquileres) =>
  ({ id, nombre, telefono: '0000-0000', createdAt: null, archivado: false, alquileres });
let n = 0;
const pago = (clienteId, placa, monto, fechaPago, extra = {}) => ({
  id: `p${++n}`, clienteId, clienteNombre: clienteId, placa, monto, fechaPago, registradoPor: 'prueba@example.com', ...extra,
});

const clientes = [
  cli('ana', 'Ana', alq('SEM', 'semanal', 1000, '2026-12-08')),   // 8 y 15 atrasados, 22 hoy, 29 próximo
  cli('beto', 'Beto', alq('MEN', 'mensual', 30000, '2026-10-31')), // oct, nov atrasados y 31 dic próximo
  cli('caro', 'Caro', alq('SUS', 'mensual', 9000, '2026-01-01', 'suspendido')),
];
const pagos = [
  pago('ana', 'SEM', 1000, '2026-12-02', { vencimiento: '2026-12-01', periodo: 'semanal', medioPago: 'sinpe' }),
  pago('beto', 'MEN', 30000, '2026-12-05', { vencimiento: '2026-09-30', periodo: 'mensual', medioPago: 'efectivo' }),
  pago('ana', 'SEM', 1000, '2026-12-03', { vencimiento: '2026-12-01', periodo: 'semanal', anulado: true, motivoAnulacion: 'doble' }),
  pago('ana', 'SEM', 500, '2026-11-10'),
];
const valor = (r, titulo) => r.resumen.find((x) => x.titulo === titulo)?.valor;
const sumaTabla = (t) => {
  const i = t.columnas.findIndex((c) => c.tipo === 'monto');
  return t.filas.reduce((s, f) => s + f[i], 0);
};

test('resumen del mes: los cuatro estados suman el total esperado y la tabla', () => {
  const r = resumenDelMes(clientes, pagos, '2026-12', null, HOY);
  assert.equal(valor(r, 'Pagado'), 1000);
  assert.equal(valor(r, 'Atrasado'), 2000);
  assert.equal(valor(r, 'Vence hoy'), 1000);
  assert.equal(valor(r, 'Próximo a cobrar'), 31000);
  assert.equal(valor(r, 'Total esperado'), 35000);
  assert.equal(sumaTabla(r.tablas[0]), 35000);
  assert.equal(valor(r, 'Porcentaje cobrado'), 1000 / 4000);
});

test('resumen del mes: el dinero recibido y la deuda anterior van aparte', () => {
  const r = resumenDelMes(clientes, pagos, '2026-12', null, HOY);
  assert.equal(valor(r, 'Dinero recibido en el mes'), 31000); // incluye septiembre pagado en diciembre
  assert.equal(valor(r, 'Recibido el mes anterior'), 500);
  assert.equal(valor(r, 'Deuda de meses anteriores'), 60000);
});

test('resumen del mes: filtrar por estado cambia la lista, no los totales', () => {
  const r = resumenDelMes(clientes, pagos, '2026-12', 'atrasado', HOY);
  assert.equal(sumaTabla(r.tablas[0]), 2000);
  assert.equal(valor(r, 'Total esperado'), 35000);
});

test('resumen de un mes viejo: avisa que los pagos no dicen qué cubrían y no da porcentaje', () => {
  const r = resumenDelMes(clientes, pagos, '2026-11', null, HOY);
  assert.equal(valor(r, 'Dinero recibido en el mes'), 500);
  assert.equal(valor(r, 'Pagado'), 0);
  assert.equal(valor(r, 'Porcentaje cobrado'), undefined);
  assert.match(r.notas[0], /1 pago recibido en este mes no indica/);
});

test('resumen de un mes futuro: todo es próximo a cobrar', () => {
  const r = resumenDelMes(clientes, pagos, '2027-02', null, HOY);
  assert.equal(valor(r, 'Próximo a cobrar'), 34000); // 4 semanas y el 28 de febrero
  assert.equal(valor(r, 'Atrasado'), 0);
});

test('atrasados: agrupa por el cobro más viejo y no cuenta lo que vence hoy', () => {
  const r = reporteAtrasados(clientes, HOY);
  assert.equal(valor(r, 'Total atrasado'), 62000);
  assert.equal(valor(r, '8 a 30 días'), 2000);
  assert.equal(valor(r, '31 a 60 días'), 60000);
  assert.equal(sumaTabla(r.tablas[0]), 62000);
  assert.deepEqual(r.tablas[0].filas.map((f) => f[2]), ['MEN', 'SEM']);
});

test('próximos cobros: incluye hoy y el último día, sin atrasados', () => {
  const siete = reporteProximos(clientes, 7, HOY);
  assert.deepEqual(siete.tablas[0].filas.map((f) => f[0]), ['2026-12-22', '2026-12-29']);
  assert.equal(valor(siete, 'Por cobrar'), 2000);
  assert.equal(valor(reporteProximos(clientes, 15, HOY), 'Por cobrar'), 33000);
});

test('historial: los anulados se listan pero no suman, y los medios suman el total', () => {
  const todo = { desde: '', hasta: '', texto: '', medio: '' };
  const r = reporteHistorial(pagos, todo, HOY);
  assert.equal(r.tablas[0].filas.length, 4);
  assert.equal(valor(r, 'Total recibido'), 31500);
  assert.equal(valor(r, 'Efectivo') + valor(r, 'SINPE Móvil') + valor(r, 'No registrado'), 31500);
  assert.equal(valor(r, 'Anulados'), 1);
  const dic = reporteHistorial(pagos, { ...todo, desde: '2026-12-02', hasta: '2026-12-02', medio: 'sinpe' }, HOY);
  assert.equal(valor(dic, 'Total recibido'), 1000);
});

test('estado de cuenta: saldo con hoy incluido, sin pagos anulados ni de otros', () => {
  const r = estadoDeCuenta(clientes[0], pagos, '2026-12-01', '2026-12-31', HOY);
  assert.equal(valor(r, 'Saldo pendiente'), 3000);
  assert.equal(sumaTabla(r.tablas[0]), 3000);
  assert.equal(valor(r, 'Pagado en el rango'), 1000);
  assert.equal(r.tablas[1].filas.length, 1);
  assert.equal(r.tablas[2].filas[0][2], '2026-12-29');
});

test('Excel: montos y fechas reales, y el texto nunca es una fórmula', () => {
  const malo = cli('m', '=1+1', alq('SEM', 'semanal', 1000, '2026-12-08'));
  const hojas = hojasExcel(reporteAtrasados([malo], HOY));
  const fila = hojas[1].data[1];
  assert.deepEqual([fila[0].value, fila[0].type], ['=1+1', String]);
  assert.equal(fila[4].value.toISOString().slice(0, 10), '2026-12-08');
  assert.deepEqual([fila[8].value, fila[8].type], [2000, Number]);
  assert.ok(hojas.every((h) => h.sheet.length <= 31));
});

test('celdas: vacío, fecha y porcentaje', () => {
  assert.equal(formatCelda(null, 'monto'), '—');
  assert.equal(formatCelda(0.254, 'porcentaje'), '25 %');
  assert.match(formatCelda('2026-12-08', 'fecha'), /^0?8 dic 2026$/);
});
