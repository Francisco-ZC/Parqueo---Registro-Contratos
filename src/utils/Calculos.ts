/**
 * CÁLCULOS DE COBRO: única fuente de verdad
 * =========================================
 * Estados y totales que se muestran en pantalla. Ningún componente debe sumar
 * montos ni comparar fechas por su cuenta: así las tarjetas, la tabla, el
 * detalle y los reportes siempre coinciden. Las fechas de cobro se calculan en
 * DateUtils y las tarifas en Formatters.
 *
 * Todas las funciones reciben `hoy` ('YYYY-MM-DD') para poder probarlas.
 */

import type { Alquiler, Cliente, ClienteRow, EstadoCobro, Pago, PeriodoCobro } from '../models/Types';
import { esPagoDe } from './Clientes';
import { calcularProximaFechaUI, daysUntil, diasDePeriodo, fechaISO, todayISO } from './DateUtils';

/** Un cobro está "por vencer" cuando queda este porcentaje del periodo o menos. */
const UMBRAL_POR_VENCER = 0.4;

/** De más a menos urgente. */
const URGENCIA: EstadoCobro[] = ['vencido', 'hoy', 'por-vencer', 'al-dia'];

const PERIODOS: PeriodoCobro[] = ['semanal', 'quincenal', 'mensual'];

// ─── ESTADO ──────────────────────────────────────────────────

export function estadoCobro(
  proximoPago: string,
  periodo: PeriodoCobro,
  hoy = todayISO()
): EstadoCobro {
  const dias = daysUntil(proximoPago, hoy);
  if (dias < 0)   return 'vencido';
  if (dias === 0) return 'hoy';
  return dias / diasDePeriodo(periodo) <= UMBRAL_POR_VENCER ? 'por-vencer' : 'al-dia';
}

export function alquileresActivos(cliente: Cliente): Alquiler[] {
  return cliente.alquileres.filter((a) => a.estado === 'activo');
}

/** El alquiler que define el estado del cliente; si empatan, el de fecha más cercana. */
function masUrgente(activos: Alquiler[], hoy: string): Alquiler | null {
  const rango = (a: Alquiler) => URGENCIA.indexOf(estadoCobro(a.proximoPago, a.periodo, hoy));
  return [...activos].sort(
    (a, b) => rango(a) - rango(b) || a.proximoPago.localeCompare(b.proximoPago)
  )[0] ?? null;
}

export function calcularFila(cliente: Cliente, hoy = todayISO()): ClienteRow {
  const activos = alquileresActivos(cliente);
  const urgente = masUrgente(activos, hoy);
  return {
    ...cliente,
    urgente,
    estadoCobro: urgente ? estadoCobro(urgente.proximoPago, urgente.periodo, hoy) : null,
    montos: montosPorPeriodo(activos),
  };
}

// ─── MONTOS ──────────────────────────────────────────────────

/** Suma por periodo: un monto semanal nunca se suma con uno mensual. */
export function montosPorPeriodo(
  activos: Alquiler[]
): { periodo: PeriodoCobro; monto: number }[] {
  return PERIODOS
    .map((periodo) => ({ periodo, del: activos.filter((a) => a.periodo === periodo) }))
    .filter(({ del }) => del.length > 0)
    .map(({ periodo, del }) => ({ periodo, monto: del.reduce((s, a) => s + a.monto, 0) }));
}

/** Cuántos cobros sin pagar tiene un alquiler entre dos fechas, ambas incluidas. */
export function contarCobros(alquiler: Alquiler, desde: string, hasta: string): number {
  let n = 0;
  let fecha = alquiler.proximoPago;
  while (fecha <= hasta) {
    if (fecha >= desde) n++;
    fecha = calcularProximaFechaUI(fecha, alquiler.periodo);
  }
  return n;
}

/** Periodos con fecha anterior a hoy que siguen sin pagarse. */
export function contarVencidos(alquiler: Alquiler, hoy = todayISO()): number {
  return contarCobros(alquiler, alquiler.proximoPago, sumarDias(hoy, -1));
}

export interface ResumenCobros {
  /** Todos los periodos con fecha anterior a hoy, de este mes o de otros */
  vencido: number;
  /** Cobros sin pagar desde hoy hasta fin de mes */
  porCobrarMes: number;
}

export function resumirCobros(clientes: Cliente[], hoy = todayISO()): ResumenCobros {
  const activos = clientes.flatMap(alquileresActivos);
  const fin = finDeMes(hoy);
  return {
    vencido:      activos.reduce((s, a) => s + a.monto * contarVencidos(a, hoy), 0),
    porCobrarMes: activos.reduce((s, a) => s + a.monto * contarCobros(a, hoy, fin), 0),
  };
}

// ─── PAGOS ───────────────────────────────────────────────────

/** Suma los pagos vigentes: los anulados nunca cuentan. */
export function sumarPagos(pagos: Pago[]): number {
  return pagos.filter((p) => !p.anulado).reduce((s, p) => s + p.monto, 0);
}

export type FiltroTiempo = 'todos' | 'hoy' | 'semana' | 'mes';

/** Semana y mes de calendario: la semana empieza el lunes y el mes, el día 1. */
export function filtrarPorTiempo(pagos: Pago[], filtro: FiltroTiempo, hoy = todayISO()): Pago[] {
  if (filtro === 'todos') return pagos;
  const desde =
    filtro === 'hoy'    ? hoy :
    filtro === 'semana' ? inicioDeSemana(hoy) :
                          hoy.slice(0, 8) + '01';
  return pagos.filter((p) => p.fechaPago >= desde && p.fechaPago <= hoy);
}

/** Fecha del último pago vigente, o null si no hay ninguno. */
export function ultimoPago(pagos: Pago[], alquiler: Alquiler): string | null {
  return pagos
    .filter((p) => !p.anulado && esPagoDe(p, alquiler))
    .reduce<string | null>((max, p) => (!max || p.fechaPago > max ? p.fechaPago : max), null);
}

/**
 * Fecha de cobro que queda al anular pagos de un alquiler. Solo retrocede si
 * son los últimos cobros cubiertos: anular uno anterior dejaría un hueco que
 * una sola fecha no puede representar. Los pagos sin `vencimiento` (anteriores
 * a diciembre de 2026) no la mueven.
 */
export function fechaTrasAnular(
  proximoPago: string,
  pagos: Pick<Pago, 'vencimiento' | 'periodo'>[]
): string {
  const cubiertos = pagos
    .flatMap(({ vencimiento, periodo }) => (vencimiento && periodo ? [{ vencimiento, periodo }] : []))
    .sort((a, b) => b.vencimiento.localeCompare(a.vencimiento));

  let fecha = proximoPago;
  for (const { vencimiento, periodo } of cubiertos) {
    if (calcularProximaFechaUI(vencimiento, periodo) !== fecha) break;
    fecha = vencimiento;
  }
  return fecha;
}

// ─── FECHAS DE APOYO ─────────────────────────────────────────

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(fecha + 'T00:00:00');
  d.setDate(d.getDate() + dias);
  return fechaISO(d);
}

function finDeMes(fecha: string): string {
  const d = new Date(fecha + 'T00:00:00');
  return fechaISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

function inicioDeSemana(fecha: string): string {
  const diaSemana = new Date(fecha + 'T00:00:00').getDay(); // 0 = domingo
  return sumarDias(fecha, -((diaSemana + 6) % 7));
}
