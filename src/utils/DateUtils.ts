/**
 * UTILIDADES DE FECHAS — versión centralizada
 * =============================================
 * ÚNICA fuente de verdad para cálculo de fechas en toda la app.
 * Importar SOLO desde aquí — nunca calcular fechas inline en componentes.
 *
 *
 * SEMANAL: siempre +7 días calendario.
 *
 * QUINCENAL: se cobra el 15 y el último día del mes (28, 29, 30 o 31).
 *
 * MENSUAL: del 1 al 27 conserva su día. Del 28 en adelante se cobra
 *   siempre el último día del mes.
 *
 * CÓMO USAR:
 *   import { calcularProximaFechaUI, calcularProximaFechaTimestamp } from '../utils/DateUtils';
 *
 *   // Para mostrar en la UI (preview en formularios):
 *   const preview = calcularProximaFechaUI('2025-05-31', 'mensual'); // '2025-06-30'
 *
 *   // Para guardar en Firestore (al confirmar pago):
 *   const ts = calcularProximaFechaTimestamp(alquiler.proximoPago, alquiler.periodo);
 */

import type { PeriodoCobro } from '../models/Types';
import { Timestamp }         from 'firebase/firestore';

// ─────────────────────────────────────────────────────────────
// HELPERS INTERNOS
// ─────────────────────────────────────────────────────────────

/** Devuelve el último día del mes para un año y mes dados (0-indexed). */
function ultimoDiaDelMes(año: number, mes: number): number {
  // new Date(año, mes+1, 0) da el día 0 del mes siguiente = último día del mes actual
  return new Date(año, mes + 1, 0).getDate();
}

/** A partir de este día, un contrato mensual se cobra siempre a fin de mes. */
const DIA_FIN_DE_MES = 28;

/** Date → 'YYYY-MM-DD' en hora local. No usar toISOString(): convierte a UTC. */
export function fechaISO(fecha: Date): string {
  const y  = fecha.getFullYear();
  const m  = String(fecha.getMonth() + 1).padStart(2, '0');
  const dd = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

// ─────────────────────────────────────────────────────────────
// LÓGICA CENTRAL — calcular siguiente fecha
// ─────────────────────────────────────────────────────────────

/**
 * Dado un Date base y un periodo, devuelve el siguiente Date de pago.
 *
 * Esta es la función CORE — todo lo demás la envuelve para convertir
 * entre string ISO, Timestamp y Date.
 */
function siguienteFecha(base: Date, periodo: PeriodoCobro): Date {
  const año  = base.getFullYear();
  const mes  = base.getMonth(); // 0-indexed
  const dia  = base.getDate();

  switch (periodo) {

    case 'semanal': {
      // Simple: +7 días calendario, sin lógica especial
      const r = new Date(base);
      r.setDate(dia + 7);
      return r;
    }

    case 'quincenal': {
      const ultimo = ultimoDiaDelMes(año, mes);
      if (dia < 15)     return new Date(año, mes, 15);
      if (dia < ultimo) return new Date(año, mes, ultimo);
      return new Date(año, mes + 1, 15);
    }

    case 'mensual': {
      const ultimoSig = ultimoDiaDelMes(año, mes + 1);
      return new Date(año, mes + 1, dia >= DIA_FIN_DE_MES ? ultimoSig : dia);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// API PÚBLICA — tres variantes para los tres contextos de uso
// ─────────────────────────────────────────────────────────────

/**
 * Para la UI: recibe y devuelve string 'YYYY-MM-DD'.
 *
 * Usado en:
 * - Preview "El próximo pago será el..." en NuevoClienteModal y AgregarAlquilerModal
 * - Cualquier componente que calcule fechas para mostrar, sin guardar
 *
 * IMPORTANTE: parseamos con T00:00:00 para evitar desfases de zona horaria.
 * Sin esto, '2025-05-31' se parsea como UTC medianoche, que en UTC-6 es
 * el 30 de mayo a las 18:00 → getDate() devuelve 30 en lugar de 31.
 */
export function calcularProximaFechaUI(
  fechaBase: string,
  periodo: PeriodoCobro
): string {
  const base      = new Date(fechaBase + 'T00:00:00');
  const siguiente = siguienteFecha(base, periodo);
  return fechaISO(siguiente);
}

/**
 * Los próximos `cantidad` vencimientos, empezando por `proximoPago` inclusive.
 * Son las fechas que cubre un pago de varios periodos.
 */
export function calcularVencimientos(
  proximoPago: string,
  periodo: PeriodoCobro,
  cantidad: number
): string[] {
  const fechas: string[] = [];
  let actual = proximoPago;
  for (let i = 0; i < cantidad; i++) {
    fechas.push(actual);
    actual = calcularProximaFechaUI(actual, periodo);
  }
  return fechas;
}

/** Cuántos periodos vencieron y siguen sin pagarse, contando hoy. */
export function contarPeriodosVencidos(proximoPago: string, periodo: PeriodoCobro): number {
  let n = 0;
  let actual = proximoPago;
  while (daysUntil(actual) <= 0) {
    n++;
    actual = calcularProximaFechaUI(actual, periodo);
  }
  return n;
}

/**
 * Para Firestore: recibe Timestamp (el que está guardado en /alquiler),
 * devuelve el nuevo Timestamp para guardar como proximoPago.
 *
 * Usado en:
 * - pagoService.ts → registrarPagos()
 */
export function calcularProximaFechaTimestamp(
  base: Timestamp,
  periodo: PeriodoCobro
): Timestamp {
  const fecha     = base.toDate();
  const siguiente = siguienteFecha(fecha, periodo);
  return Timestamp.fromDate(siguiente);
}

/**
 * Para convertir una fecha ISO de formulario a Timestamp para Firestore.
 * Usado al crear alquileres (fechaPrimerPago viene como string del input date).
 */
export function isoATimestamp(fechaISO: string): Timestamp {
  return Timestamp.fromDate(new Date(fechaISO + 'T00:00:00'));
}

// ─────────────────────────────────────────────────────────────
// UTILIDADES DISPLAY — sin lógica de negocio
// ─────────────────────────────────────────────────────────────

/** Cuántos días faltan (negativo = venció hace N días) */
export function daysUntil(dateStr: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const d = new Date(dateStr + 'T00:00:00');
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - now.getTime()) / 86_400_000);
}

/** Días totales del periodo — para calcular el % de urgencia en el dashboard */
export function diasDePeriodo(periodo: PeriodoCobro): number {
  const map: Record<PeriodoCobro, number> = {
    semanal:   7,
    quincenal: 15,
    mensual:   30,
  };
  return map[periodo];
}

/** Estado visual de la fila (ok / warn / danger) */
export function calcRowStatus(
  proximoPago: string,
  periodo: PeriodoCobro
): 'ok' | 'warn' | 'danger' {
  const dias  = daysUntil(proximoPago);
  const total = diasDePeriodo(periodo);
  if (dias <= 0)              return 'danger';
  if (dias / total <= 0.4)   return 'warn';
  return 'ok';
}

/** Hoy como string ISO 'YYYY-MM-DD' en hora local */
export function todayISO(): string {
  return fechaISO(new Date());
}
