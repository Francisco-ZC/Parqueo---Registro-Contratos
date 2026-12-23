/** Utilidades sobre la lista de clientes ya cargada. */

import type { Alquiler, Cliente, Pago } from '../models/Types';

const soloAlfanumerico = (s: string) => s.replace(/[^0-9a-z]/gi, '').toLowerCase();

/** Otro cliente con la misma cédula, sin importar guiones ni espacios. */
export function clienteConCedula(
  clientes: Cliente[],
  cedula: string,
  exceptoId?: string
): Cliente | null {
  const buscada = soloAlfanumerico(cedula);
  if (!buscada) return null;
  return clientes.find(
    (c) => c.id !== exceptoId && soloAlfanumerico(c.cedula ?? '') === buscada
  ) ?? null;
}

/** Un pago conserva la placa que tenía el alquiler al pagarse, aunque luego se corrija. */
export function esPagoDe(pago: Pago, alquiler: Alquiler): boolean {
  return pago.clienteId === alquiler.clienteId &&
    (pago.placa === alquiler.placa || !!alquiler.placasAnteriores?.includes(pago.placa));
}

/** El alquiler actual de un pago, o null si ya se eliminó. */
export function alquilerDelPago(pago: Pago, clientes: Cliente[]): Alquiler | null {
  const alquileres = clientes.find((c) => c.id === pago.clienteId)?.alquileres ?? [];
  return alquileres.find((a) => a.placa === pago.placa)
    ?? alquileres.find((a) => esPagoDe(pago, a))
    ?? null;
}
