import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularFila, contarCobros, contarVencidos, estadoCobro, filtrarPorTiempo,
  montosPorPeriodo, resumirCobros, ultimoPago,
} from '@app/utils/Calculos';
import { calcularVencimientos, fechaISO } from '@app/utils/DateUtils';
import { calcTarifa, formatFecha } from '@app/utils/Formatters';

const HOY = '2026-12-22'; // martes

const alquiler = (placa, periodo, monto, proximoPago, estado = 'activo') =>
  ({ placa, clienteId: 'c1', tipoVehiculo: 'moto', tipoContrato: 'diurno', periodo, monto, proximoPago, estado });
const cliente = (...alquileres) => ({ id: 'c1', nombre: 'Prueba', createdAt: null, alquileres });
const pago = (placa, fechaPago, monto = 1000, clienteId = 'c1') => ({ placa, fechaPago, monto, clienteId });

test('estado: vence hoy no es vencido', () => {
  assert.equal(estadoCobro('2026-12-21', 'mensual', HOY), 'vencido');
  assert.equal(estadoCobro('2026-12-22', 'mensual', HOY), 'hoy');
  assert.equal(estadoCobro('2026-12-23', 'mensual', HOY), 'por-vencer');
});

test('por vencer: 2 días en semanal, 6 en quincenal y 12 en mensual', () => {
  const casos = [
    ['semanal', '2026-12-24', '2026-12-25'],
    ['quincenal', '2026-12-28', '2026-12-29'],
    ['mensual', '2027-01-03', '2027-01-04'],
  ];
  for (const [periodo, ultimo, siguiente] of casos) {
    assert.equal(estadoCobro(ultimo, periodo, HOY), 'por-vencer');
    assert.equal(estadoCobro(siguiente, periodo, HOY), 'al-dia');
  }
});

test('la fila usa el alquiler más urgente, con su propio periodo', () => {
  const fila = calcularFila(cliente(
    alquiler('SEM', 'semanal', 3750, '2026-12-27'),
    alquiler('MEN', 'mensual', 15000, '2026-12-31'),
    alquiler('SUS', 'mensual', 15000, '2026-01-01', 'suspendido'),
  ), HOY);
  assert.equal(fila.urgente.placa, 'MEN');
  assert.equal(fila.estadoCobro, 'por-vencer');
  const vacia = calcularFila(cliente(), HOY);
  assert.equal(vacia.urgente, null);
  assert.equal(vacia.estadoCobro, null);
});

test('no se suman montos de periodos distintos', () => {
  assert.deepEqual(
    montosPorPeriodo([
      alquiler('A', 'mensual', 15000, HOY), alquiler('B', 'semanal', 3750, HOY), alquiler('C', 'mensual', 30000, HOY),
    ]),
    [{ periodo: 'semanal', monto: 3750 }, { periodo: 'mensual', monto: 45000 }]
  );
});

test('vencido y por cobrar no se traslapan', () => {
  const semanal = alquiler('A', 'semanal', 3750, '2026-12-08'); // 8 y 15 vencidos; 22 y 29 por cobrar
  assert.equal(contarVencidos(semanal, HOY), 2);
  assert.equal(contarCobros(semanal, HOY, '2026-12-31'), 2);
  const datos = [cliente(
    semanal,
    alquiler('B', 'mensual', 15000, '2026-12-31'),
    alquiler('C', 'mensual', 15000, '2027-01-01'),
    alquiler('D', 'mensual', 99999, '2026-01-01', 'suspendido'),
  )];
  assert.deepEqual(resumirCobros(datos, HOY), { vencido: 7500, porCobrarMes: 22500 });
});

test('un cobro vencido de meses anteriores cuenta todos sus periodos', () => {
  const datos = [cliente(alquiler('A', 'mensual', 15000, '2026-10-31'))]; // 31 oct y 30 nov; 31 dic por cobrar
  assert.deepEqual(resumirCobros(datos, HOY), { vencido: 30000, porCobrarMes: 15000 });
});

test('esta semana y este mes son de calendario', () => {
  const pagos = ['2026-11-30', '2026-12-01', '2026-12-20', '2026-12-21', '2026-12-22'].map((f) => pago('A', f));
  const cuantos = (filtro, hoy = HOY) => filtrarPorTiempo(pagos, filtro, hoy).length;
  assert.equal(cuantos('todos'), 5);
  assert.equal(cuantos('hoy'), 1);
  assert.equal(cuantos('semana'), 2);
  assert.equal(cuantos('mes'), 4);
  assert.equal(cuantos('semana', '2026-12-20'), 1); // domingo: la semana empezó el lunes 14
});

test('último pago sale de los pagos reales del mismo cliente', () => {
  const a = alquiler('A', 'semanal', 3750, HOY);
  assert.equal(ultimoPago([], a), null);
  assert.equal(
    ultimoPago([pago('A', '2026-12-01'), pago('A', '2026-12-08'), pago('B', '2026-12-20'), pago('A', '2026-12-21', 1, 'otro')], a),
    '2026-12-08'
  );
});

test('quincena: el 15 y el último día del mes', () => {
  assert.deepEqual(
    calcularVencimientos('2026-01-15', 'quincenal', 5),
    ['2026-01-15', '2026-01-31', '2026-02-15', '2026-02-28', '2026-03-15']
  );
  assert.deepEqual(calcularVencimientos('2026-01-10', 'quincenal', 2), ['2026-01-10', '2026-01-15']);
  assert.deepEqual(calcularVencimientos('2028-02-15', 'quincenal', 2), ['2028-02-15', '2028-02-29']);
});

test('mensual: del 28 en adelante, siempre a fin de mes', () => {
  for (const dia of ['28', '30', '31']) {
    assert.deepEqual(
      calcularVencimientos(`2026-01-${dia}`, 'mensual', 4).slice(1),
      ['2026-02-28', '2026-03-31', '2026-04-30']
    );
  }
  assert.deepEqual(calcularVencimientos('2026-12-27', 'mensual', 3), ['2026-12-27', '2027-01-27', '2027-02-27']);
});

test('las fechas usan la hora local', () => {
  assert.match(formatFecha('2026-12-15'), /^15 dic/);
  assert.equal(fechaISO(new Date(2026, 11, 31, 20)), '2026-12-31'); // pago de noche
});

test('tarifa semanal de moto', () => {
  assert.equal(calcTarifa('moto', 'semanal', 'diurno'), 3750);
  assert.equal(calcTarifa('moto', 'semanal', 'ambos'), 7500);
});
