import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DB, control, escribir } from 'firebase/firestore'; // la base simulada
import { anularPagos, registrarPagos } from '@app/services/pagoService';
import {
  editarAlquiler, eliminarAlquiler, reactivarAlquiler, suspenderAlquiler,
} from '@app/services/alquilerService';
import { archivarCliente, eliminarCliente, restaurarCliente } from '@app/services/clienteService';
import { fechaTrasAnular, sumarPagos, ultimoPago } from '@app/utils/Calculos';
import { alquilerDelPago, clienteConCedula } from '@app/utils/Clientes';
import { fechaISO, isoATimestamp } from '@app/utils/DateUtils';

const HOY = '2026-12-22';
const USUARIO = 'prueba@example.com';

const guardarAlquiler = (placa, fecha, cambios = {}) => escribir(`alquiler/${placa}`, {
  clienteId: 'c1', tipoVehiculo: 'moto', tipoContrato: 'diurno', periodo: 'semanal', monto: 3750,
  proximoPago: isoATimestamp(fecha), ultimaFechaPago: isoATimestamp(fecha), estado: 'activo', ...cambios,
});
const alquiler = (placa) => DB.get(`alquiler/${placa}`)?.data;
const proximo = (placa) => fechaISO(alquiler(placa).proximoPago.toDate());
const de = (coleccion) => [...DB]
  .filter(([path]) => path.startsWith(`${coleccion}/`))
  .map(([path, d]) => ({ id: path.split('/')[1], ...d.data }));
const pagar = (placa, fecha, periodos) => registrarPagos({
  clienteId: 'c1', clienteNombre: 'Prueba', registradoPor: USUARIO, medioPago: 'sinpe', referencia: '',
  items: [{ placa, proximoPago: fecha, periodos, monto: 3750 }],
});
const anular = (pagos, placa, motivo = 'Se registró dos veces') => anularPagos({
  pagoIds: pagos.map((p) => p.id), motivo, usuario: USUARIO,
  alquiler: placa ? { placa, proximoPago: proximo(placa) } : null,
});
const visto = (placa) => {
  const { tipoVehiculo, tipoContrato, periodo, monto } = alquiler(placa);
  return { placa, tipoVehiculo, tipoContrato, periodo, monto, proximoPago: proximo(placa) };
};

beforeEach(() => { DB.clear(); control.fallo = null; });

// ─── Anular pagos ───

test('anular el último pago devuelve la fecha y conserva el registro', async () => {
  guardarAlquiler('A', HOY);
  await pagar('A', HOY, 1);
  await anular(de('pago'), 'A');
  const [pago] = de('pago');
  assert.equal(pago.anulado, true);
  assert.equal(pago.anuladoPor, USUARIO);
  assert.equal(pago.motivoAnulacion, 'Se registró dos veces');
  assert.ok(pago.anuladoEn);
  assert.equal(pago.monto, 3750);
  assert.equal(proximo('A'), HOY);
});

test('anular varios periodos devuelve la fecha del primero', async () => {
  guardarAlquiler('A', '2026-12-08');
  await pagar('A', '2026-12-08', 3);
  await anular(de('pago'), 'A');
  assert.equal(proximo('A'), '2026-12-08');
});

test('anular un cobro intermedio no mueve la fecha', async () => {
  guardarAlquiler('A', '2026-12-08');
  await pagar('A', '2026-12-08', 3);
  await anular([de('pago')[0]], 'A');
  assert.equal(proximo('A'), '2026-12-29');
});

test('fecha tras anular: quincena, fin de mes y pagos viejos', () => {
  const p = (vencimiento, periodo) => ({ vencimiento, periodo });
  assert.equal(fechaTrasAnular('2026-12-15', [p('2026-12-10', 'quincenal')]), '2026-12-10');
  assert.equal(fechaTrasAnular('2027-02-28', [p('2027-01-28', 'mensual')]), '2027-01-28');
  assert.equal(fechaTrasAnular('2027-02-28', [p(undefined, undefined)]), '2027-02-28');
  // se corrigió la fecha a mano después del pago
  assert.equal(fechaTrasAnular('2027-03-05', [p('2027-01-28', 'mensual')]), '2027-03-05');
});

test('no se anula dos veces, ni sin motivo, ni a medias', async () => {
  guardarAlquiler('A', HOY);
  await pagar('A', HOY, 1);
  await assert.rejects(anular(de('pago'), 'A', '  '), /motivo/);
  control.fallo = 'unavailable';
  await assert.rejects(anular(de('pago'), 'A'));
  assert.equal(de('pago')[0].anulado, undefined);
  assert.equal(proximo('A'), '2026-12-29');

  const r = await Promise.allSettled([anular(de('pago'), 'A'), anular(de('pago'), 'A')]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(proximo('A'), HOY);
});

test('si el alquiler cambió desde que se abrió la ventana, no se anula', async () => {
  guardarAlquiler('A', HOY);
  await pagar('A', HOY, 1);
  const [primero] = de('pago');
  await pagar('A', '2026-12-29', 1);
  await assert.rejects(anularPagos({
    pagoIds: [primero.id], motivo: 'error', usuario: USUARIO,
    alquiler: { placa: 'A', proximoPago: '2026-12-29' },
  }), /cambió/);
  assert.ok(de('pago').every((p) => !p.anulado));
});

test('los anulados no cuentan en totales ni como último pago', () => {
  const pago = (fechaPago, anulado) => ({ clienteId: 'c1', placa: 'A', monto: 1000, fechaPago, anulado });
  const pagos = [pago('2026-12-01', false), pago('2026-12-20', true)];
  assert.equal(sumarPagos(pagos), 1000);
  assert.equal(ultimoPago(pagos, { placa: 'A', clienteId: 'c1' }), '2026-12-01');
});

// ─── Editar alquiler ───

test('corregir la placa conserva el alquiler y sus pagos', async () => {
  guardarAlquiler('MAL', HOY);
  await pagar('MAL', HOY, 1);
  await editarAlquiler(visto('MAL'), { ...visto('MAL'), placa: ' bien ' }, USUARIO);
  assert.equal(alquiler('MAL'), undefined);
  assert.equal(proximo('BIEN'), '2026-12-29');
  assert.deepEqual(alquiler('BIEN').placasAnteriores, ['MAL']);

  const enPantalla = { placa: 'BIEN', clienteId: 'c1', placasAnteriores: ['MAL'] };
  const pago = { clienteId: 'c1', placa: 'MAL', monto: 1, fechaPago: HOY };
  assert.equal(ultimoPago([pago], enPantalla), HOY);
  assert.equal(alquilerDelPago(pago, [{ id: 'c1', alquileres: [enPantalla] }]), enPantalla);

  await anular(de('pago'), 'BIEN');
  assert.equal(proximo('BIEN'), HOY);
});

test('la placa corregida no puede ser la de otro alquiler', async () => {
  guardarAlquiler('A', HOY);
  guardarAlquiler('B', HOY, { clienteId: 'c2' });
  await assert.rejects(editarAlquiler(visto('A'), { ...visto('A'), placa: 'b' }, USUARIO), /ya está registrada/);
  assert.equal(alquiler('B').clienteId, 'c2');
  assert.ok(alquiler('A'));
});

test('editar guarda solo lo que cambió y anota quién lo hizo', async () => {
  guardarAlquiler('A', HOY);
  await editarAlquiler(visto('A'), { ...visto('A'), monto: 5000, proximoPago: '2027-01-02' }, USUARIO);
  assert.equal(alquiler('A').monto, 5000);
  assert.equal(proximo('A'), '2027-01-02');
  const [cambio] = de('cambio');
  assert.deepEqual(cambio.antes, { monto: 3750, proximoPago: HOY });
  assert.deepEqual(cambio.despues, { monto: 5000, proximoPago: '2027-01-02' });
  assert.equal(cambio.usuario, USUARIO);
});

test('editar no pisa un pago hecho mientras tanto', async () => {
  guardarAlquiler('A', HOY);
  const antes = visto('A');
  await pagar('A', HOY, 1);
  await assert.rejects(editarAlquiler(antes, { ...antes, proximoPago: '2026-12-23' }, USUARIO), /cambió/);
  assert.equal(proximo('A'), '2026-12-29');
  await assert.rejects(editarAlquiler(visto('A'), { ...visto('A'), monto: 0 }, USUARIO), /mayor que cero/);
});

test('suspender, reactivar con fecha nueva y eliminar quedan anotados', async () => {
  guardarAlquiler('A', '2026-06-01');
  await suspenderAlquiler('A', USUARIO);
  assert.equal(alquiler('A').estado, 'suspendido');
  await reactivarAlquiler('A', '2027-01-05', USUARIO);
  assert.equal(proximo('A'), '2027-01-05');
  await assert.rejects(reactivarAlquiler('A', '2027-02-05', USUARIO), /ya estaba activo/);
  await eliminarAlquiler('A', USUARIO);
  assert.equal(alquiler('A'), undefined);
  assert.deepEqual(de('cambio').map((c) => c.accion), ['suspender', 'reactivar', 'eliminar']);
});

// ─── Clientes ───

test('archivar exige no tener alquileres activos y se puede restaurar', async () => {
  escribir('cliente/c1', { nombre: 'Prueba' });
  guardarAlquiler('A', HOY);
  await assert.rejects(archivarCliente('c1', USUARIO), /activos/);
  await suspenderAlquiler('A', USUARIO);
  await archivarCliente('c1', USUARIO);
  assert.equal(DB.get('cliente/c1').data.archivado, true);
  await restaurarCliente('c1', USUARIO);
  assert.equal(DB.get('cliente/c1').data.archivado, false);
});

test('solo se elimina un cliente sin alquileres ni pagos', async () => {
  escribir('cliente/c1', { nombre: 'Prueba' });
  guardarAlquiler('A', HOY);
  await assert.rejects(eliminarCliente('c1', USUARIO), /Archivalo/);
  await pagar('A', HOY, 1);
  await eliminarAlquiler('A', USUARIO);
  await assert.rejects(eliminarCliente('c1', USUARIO), /Archivalo/); // le queda un pago
  escribir('cliente/c2', { nombre: 'Vacío' });
  await eliminarCliente('c2', USUARIO);
  assert.equal(DB.has('cliente/c2'), false);
  assert.ok(DB.has('cliente/c1'));
});

test('avisa si la cédula ya es de otro cliente', () => {
  const clientes = [{ id: 'c1', cedula: '9-0000-0001' }, { id: 'c2', cedula: null }];
  assert.equal(clienteConCedula(clientes, '900000001')?.id, 'c1');
  assert.equal(clienteConCedula(clientes, '9-0000-0001', 'c1'), null);
  assert.equal(clienteConCedula(clientes, ''), null);
});
