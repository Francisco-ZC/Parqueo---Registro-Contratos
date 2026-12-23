import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DB, control, escribir } from 'firebase/firestore'; // la base simulada
import { registrarPagos } from '@app/services/pagoService';
import { crearAlquiler, reactivarAlquiler, suspenderAlquiler } from '@app/services/alquilerService';
import { crearClienteConAlquileres } from '@app/services/clienteService';
import { fechaISO, isoATimestamp } from '@app/utils/DateUtils';

const HOY = '2026-12-22';

const guardarAlquiler = (placa, fecha, cambios = {}) => escribir(`alquiler/${placa}`, {
  clienteId: 'c1', tipoVehiculo: 'moto', tipoContrato: 'diurno', periodo: 'semanal', monto: 3750,
  proximoPago: isoATimestamp(fecha), ultimaFechaPago: isoATimestamp(fecha), estado: 'activo', ...cambios,
});
const alquiler = (placa) => DB.get(`alquiler/${placa}`).data;
const proximo = (placa) => fechaISO(alquiler(placa).proximoPago.toDate());
const pagos = () => [...DB].filter(([path]) => path.startsWith('pago/')).map(([, d]) => d.data);

const item = (placa, proximoPago = HOY, periodos = 1, monto = 3750) => ({ placa, proximoPago, periodos, monto });
const solicitud = (...items) => ({
  clienteId: 'c1', clienteNombre: 'Prueba', registradoPor: 'prueba@example.com',
  medioPago: 'sinpe', referencia: '', items,
});
const nuevo = (placa) => ({
  placa, tipoVehiculo: 'moto', tipoContrato: 'diurno', periodo: 'mensual', monto: 15000,
  fechaPrimerPago: isoATimestamp(HOY),
});
const exitos = (resultados) => resultados.filter((r) => r.status === 'fulfilled').length;

beforeEach(() => { DB.clear(); control.fallo = null; control.intentos = 0; });

test('un pago avanza la fecha y guarda qué cobro cubre', async () => {
  guardarAlquiler('A', HOY);
  await registrarPagos(solicitud(item('A')));
  assert.equal(pagos().length, 1);
  assert.equal(fechaISO(pagos()[0].vencimiento.toDate()), HOY);
  assert.equal(proximo('A'), '2026-12-29');
});

test('cinco confirmaciones a la vez registran un solo pago', async () => {
  guardarAlquiler('A', HOY);
  const r = await Promise.allSettled(Array.from({ length: 5 }, () => registrarPagos(solicitud(item('A')))));
  assert.equal(exitos(r), 1);
  assert.equal(pagos().length, 1);
  assert.equal(proximo('A'), '2026-12-29');
  assert.ok(control.intentos > 5, 'las transacciones debían competir');
});

test('repetir la misma confirmación se rechaza', async () => {
  guardarAlquiler('A', HOY);
  await registrarPagos(solicitud(item('A')));
  await assert.rejects(registrarPagos(solicitud(item('A'))), /cambió/);
  assert.equal(pagos().length, 1);
});

test('si falla la conexión no queda nada a medias', async () => {
  guardarAlquiler('A', HOY);
  guardarAlquiler('B', HOY);
  control.fallo = 'unavailable';
  await assert.rejects(registrarPagos(solicitud(item('A'), item('B'))));
  assert.equal(pagos().length, 0);
  assert.equal(proximo('A'), HOY);
});

test('un vehículo suspendido rechaza todo el pago', async () => {
  guardarAlquiler('A', HOY);
  guardarAlquiler('B', HOY, { estado: 'suspendido' });
  await assert.rejects(registrarPagos(solicitud(item('A'), item('B'))), /activo/);
  assert.equal(pagos().length, 0);
});

test('varios periodos crean un pago por cada uno, con la misma operación', async () => {
  guardarAlquiler('A', '2026-12-08');
  await registrarPagos(solicitud(item('A', '2026-12-08', 3)));
  assert.deepEqual(
    pagos().map((p) => fechaISO(p.vencimiento.toDate())),
    ['2026-12-08', '2026-12-15', '2026-12-22']
  );
  assert.equal(new Set(pagos().map((p) => p.operacionId)).size, 1);
  assert.equal(proximo('A'), '2026-12-29');
});

test('solo se cobra el vehículo escogido y con el monto que se vio', async () => {
  guardarAlquiler('A', HOY);
  guardarAlquiler('B', HOY);
  await registrarPagos(solicitud(item('A')));
  assert.equal(proximo('B'), HOY);
  await assert.rejects(registrarPagos(solicitud(item('B', HOY, 1, 1))), /monto/);
});

test('una placa existente no reemplaza el alquiler de otro cliente', async () => {
  guardarAlquiler('VARIOS', HOY);
  await assert.rejects(crearAlquiler({ ...nuevo(' varios '), clienteId: 'c2' }), /ya está registrada/);
  assert.equal(alquiler('VARIOS').clienteId, 'c1');
});

test('dos altas simultáneas de la misma placa: solo entra una', async () => {
  const r = await Promise.allSettled(
    ['c1', 'c2'].map((clienteId) => crearAlquiler({ ...nuevo('Q'), clienteId }))
  );
  assert.equal(exitos(r), 1);
});

test('si una placa falla tampoco se crea el cliente', async () => {
  guardarAlquiler('A', HOY);
  await assert.rejects(crearClienteConAlquileres({ nombre: 'N' }, [nuevo('Z'), nuevo('a')]), /ya está registrada/);
  await assert.rejects(crearClienteConAlquileres({ nombre: 'N' }, [nuevo('Z'), nuevo('z')]), /repetida/);
  assert.equal(DB.size, 1);
  await crearClienteConAlquileres({ nombre: 'N' }, [nuevo('Z')]);
  assert.equal(DB.size, 3);
});

test('reactivar usa la nueva fecha y no se puede repetir', async () => {
  guardarAlquiler('A', '2026-06-01');
  await suspenderAlquiler('A');
  assert.equal(alquiler('A').estado, 'suspendido');
  await reactivarAlquiler('A', isoATimestamp('2027-01-05'));
  assert.equal(alquiler('A').estado, 'activo');
  assert.equal(proximo('A'), '2027-01-05');
  await assert.rejects(reactivarAlquiler('A', isoATimestamp('2027-02-05')), /ya estaba activo/);
  assert.equal(proximo('A'), '2027-01-05');
});
