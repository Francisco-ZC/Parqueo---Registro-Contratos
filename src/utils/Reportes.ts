/**
 * REPORTES
 * ========
 * Cada función arma un Reporte completo: resumen, tablas y notas. La pantalla,
 * el PDF y el Excel muestran ese mismo objeto, así que no pueden dar totales
 * distintos. Los cálculos de cobro vienen de Calculos y DateUtils.
 *
 * DOS PREGUNTAS QUE NO SE MEZCLAN:
 * - Cuánto dinero entró en un mes: por fecha de pago.
 * - Quién está al día con un mes: por la fecha de cobro que cubre cada pago.
 */

import type { Alquiler, Cliente, MedioPago, Pago } from '../models/Types';
import { alquileresActivos, contarVencidos, sumarPagos } from './Calculos';
import { calcularVencimientos, calcularProximaFechaUI, daysUntil, fechaISO, todayISO } from './DateUtils';
import { formatFecha, labelMedioPago, labelPeriodo } from './Formatters';

// ─── FORMA COMÚN ─────────────────────────────────────────────

export type TipoDato = 'texto' | 'fecha' | 'monto' | 'numero' | 'porcentaje';
export type Celda = string | number | null;

export interface Tabla {
  titulo: string;
  columnas: { titulo: string; tipo: TipoDato }[];
  filas: Celda[][];
  vacia: string; // texto cuando no hay filas
}

export interface Reporte {
  titulo: string;
  archivo: string; // sin extensión
  filtros: string[];
  resumen: { titulo: string; valor: number; tipo: TipoDato; detalle?: string }[];
  grafico?: { titulo: string; puntos: { etiqueta: string; valor: number }[] }; // solo en pantalla
  tablas: Tabla[];
  notas: string[];
}

export const texto  = (titulo: string) => ({ titulo, tipo: 'texto'  as const });
export const fecha  = (titulo: string) => ({ titulo, tipo: 'fecha'  as const });
export const monto  = (titulo: string) => ({ titulo, tipo: 'monto'  as const });
export const numero = (titulo: string) => ({ titulo, tipo: 'numero' as const });

export const cantidad = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const sumar = (cobros: { monto: number }[]) => cobros.reduce((s, c) => s + c.monto, 0);

function sumarDias(iso: string, dias: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + dias);
  return fechaISO(d);
}

// ─── COBROS ──────────────────────────────────────────────────

export type EstadoMes = 'pagado' | 'atrasado' | 'hoy' | 'proximo';

export const ESTADOS_MES: Record<EstadoMes, string> = {
  pagado:   'Pagado',
  atrasado: 'Atrasado',
  hoy:      'Vence hoy',
  proximo:  'Próximo a cobrar',
};

interface Cobro {
  cliente: string;
  telefono: string | null;
  placa: string;
  periodo: string;
  fecha: string;
  monto: number;
  estado: EstadoMes;
  fechaPago: string | null;
}

/** Cobros sin pagar de los alquileres activos, desde el más viejo hasta `hasta`. */
function cobrosPendientes(clientes: Cliente[], hasta: string, hoy: string): Cobro[] {
  return clientes.flatMap((c) => alquileresActivos(c).flatMap((a) => {
    const cobros: Cobro[] = [];
    for (let f = a.proximoPago; f <= hasta; f = calcularProximaFechaUI(f, a.periodo)) {
      cobros.push({
        cliente: c.nombre, telefono: c.telefono ?? null, placa: a.placa,
        periodo: labelPeriodo(a.periodo), fecha: f, monto: a.monto,
        estado: f < hoy ? 'atrasado' : f === hoy ? 'hoy' : 'proximo', fechaPago: null,
      });
    }
    return cobros;
  }));
}

const porFecha = (a: Cobro, b: Cobro) =>
  a.fecha.localeCompare(b.fecha) || a.cliente.localeCompare(b.cliente);

// ─── 1. RESUMEN DEL MES ──────────────────────────────────────

/** 'YYYY-MM' → 'diciembre de 2026' */
export function nombreMes(mes: string): string {
  return new Date(mes + '-01T00:00:00').toLocaleDateString('es-CR', { month: 'long', year: 'numeric' });
}

export function mesAnterior(mes: string): string {
  return sumarDias(mes + '-01', -1).slice(0, 7);
}

export function resumenDelMes(
  clientes: Cliente[],
  pagos: Pago[],
  mes: string,
  estado: EstadoMes | null = null,
  hoy = todayISO()
): Reporte {
  const inicio = mes + '-01';
  const [y, m] = mes.split('-').map(Number);
  const fin    = fechaISO(new Date(y, m, 0));
  const vigentes = pagos.filter((p) => !p.anulado);
  const telefonos = new Map(clientes.map((c) => [c.id, c.telefono ?? null]));

  const pagados: Cobro[] = vigentes
    .filter((p) => p.vencimiento?.startsWith(mes))
    .map((p) => ({
      cliente: p.clienteNombre, telefono: telefonos.get(p.clienteId) ?? null, placa: p.placa,
      periodo: p.periodo ? labelPeriodo(p.periodo) : '', fecha: p.vencimiento!, monto: p.monto,
      estado: 'pagado', fechaPago: p.fechaPago,
    }));
  const pendientes = cobrosPendientes(clientes, fin, hoy);
  const cobros     = [...pagados, ...pendientes.filter((c) => c.fecha >= inicio)].sort(porFecha);
  const de         = (e: EstadoMes) => cobros.filter((c) => c.estado === e);

  const recibido = (cual: string) => sumarPagos(vigentes.filter((p) => p.fechaPago.startsWith(cual)));
  const deudaAnterior = pendientes.filter((c) => c.fecha < inicio && c.fecha < hoy);
  // Pagos viejos: se sabe cuándo se pagaron, no qué cobro cubrían
  const sinCobro = vigentes.filter((p) => !p.vencimiento && p.fechaPago.startsWith(mes));
  const exigible = cobros.filter((c) => c.fecha <= hoy);

  const tarjeta = (titulo: string, lista: Cobro[]) => ({
    titulo, valor: sumar(lista), tipo: 'monto' as const, detalle: cantidad(lista.length, 'cobro', 'cobros'),
  });
  const visibles = estado ? de(estado) : cobros;

  return {
    titulo:  `Resumen de ${nombreMes(mes)}`,
    archivo: `resumen_${mes}${estado ? `_${estado}` : ''}`,
    filtros: [`Mes: ${nombreMes(mes)}`, ...(estado ? [`Lista: solo ${ESTADOS_MES[estado].toLowerCase()}`] : [])],
    resumen: [
      tarjeta('Total esperado', cobros),
      ...(Object.keys(ESTADOS_MES) as EstadoMes[]).map((e) => tarjeta(ESTADOS_MES[e], de(e))),
      ...(exigible.length > 0 && sinCobro.length === 0 ? [{
        titulo: 'Porcentaje cobrado', tipo: 'porcentaje' as const,
        valor: sumar(exigible.filter((c) => c.estado === 'pagado')) / sumar(exigible),
        detalle: 'de lo que ya venció',
      }] : []),
      {
        titulo: 'Dinero recibido en el mes', valor: recibido(mes), tipo: 'monto',
        detalle: 'incluye pagos de otros meses',
      },
      { titulo: 'Recibido el mes anterior', valor: recibido(mesAnterior(mes)), tipo: 'monto' },
      tarjeta('Deuda de meses anteriores', deudaAnterior),
    ],
    tablas: [{
      titulo: estado ? ESTADOS_MES[estado] : 'Cobros del mes',
      columnas: [
        fecha('Fecha de cobro'), texto('Cliente'), texto('Teléfono'), texto('Placa'), texto('Periodo'),
        texto('Estado'), fecha('Pagado el'), monto('Monto'),
      ],
      filas: visibles.map((c) => [
        c.fecha, c.cliente, c.telefono, c.placa, c.periodo, ESTADOS_MES[c.estado], c.fechaPago, c.monto,
      ]),
      vacia: 'No hay cobros para mostrar en este mes.',
    }],
    notas: [
      ...(sinCobro.length > 0 ? [
        `${cantidad(sinCobro.length, 'pago recibido', 'pagos recibidos')} en este mes no ` +
        `${sinCobro.length === 1 ? 'indica' : 'indican'} qué cobro cubrían, porque son anteriores a esa mejora. ` +
        'Cuentan en el dinero recibido, pero no en el total esperado ni en lo pagado.',
      ] : []),
      'Los alquileres suspendidos no generan cobros pendientes.',
    ],
  };
}

// ─── 2. ATRASADOS POR ANTIGÜEDAD ─────────────────────────────

const RANGOS: { titulo: string; hasta: number }[] = [
  { titulo: '1 a 7 días',     hasta: 7 },
  { titulo: '8 a 30 días',    hasta: 30 },
  { titulo: '31 a 60 días',   hasta: 60 },
  { titulo: '61 a 90 días',   hasta: 90 },
  { titulo: 'Más de 90 días', hasta: Infinity },
];

export function reporteAtrasados(clientes: Cliente[], hoy = todayISO()): Reporte {
  const filas = clientes
    .flatMap((c) => alquileresActivos(c).map((a) => ({ c, a, periodos: contarVencidos(a, hoy) })))
    .filter(({ periodos }) => periodos > 0)
    .map(({ c, a, periodos }) => {
      const dias = -daysUntil(a.proximoPago, hoy);
      return {
        cliente: c, a, periodos, dias, monto: a.monto * periodos,
        rango: RANGOS.find((r) => dias <= r.hasta)!.titulo,
      };
    })
    .sort((x, y) => y.dias - x.dias || y.monto - x.monto);
  const clientesDistintos = new Set(filas.map((f) => f.cliente.id)).size;

  return {
    titulo:  'Atrasados por antigüedad',
    archivo: `atrasados_${hoy}`,
    filtros: [`Al ${formatFecha(hoy)}`],
    resumen: [
      {
        titulo: 'Total atrasado', valor: sumar(filas), tipo: 'monto',
        detalle: cantidad(clientesDistintos, 'cliente', 'clientes'),
      },
      ...RANGOS.map(({ titulo }) => {
        const del = filas.filter((f) => f.rango === titulo);
        return { titulo, valor: sumar(del), tipo: 'monto' as const, detalle: cantidad(del.length, 'vehículo', 'vehículos') };
      }),
    ],
    tablas: [{
      titulo: 'Vehículos con cobros atrasados',
      columnas: [
        texto('Cliente'), texto('Teléfono'), texto('Placa'), texto('Periodo'), fecha('Debe desde'),
        numero('Días'), texto('Antigüedad'), numero('Periodos sin pagar'), monto('Monto'),
      ],
      filas: filas.map((f) => [
        f.cliente.nombre, f.cliente.telefono ?? null, f.a.placa, labelPeriodo(f.a.periodo), f.a.proximoPago,
        f.dias, f.rango, f.periodos, f.monto,
      ]),
      vacia: 'No hay cobros atrasados.',
    }],
    notas: [
      'La antigüedad se cuenta desde el cobro más viejo sin pagar de cada vehículo.',
      'No incluye los cobros que vencen hoy.',
    ],
  };
}

// ─── 3. PRÓXIMOS COBROS ──────────────────────────────────────

export function reporteProximos(clientes: Cliente[], dias: number, hoy = todayISO()): Reporte {
  const hasta  = sumarDias(hoy, dias);
  const cobros = cobrosPendientes(clientes, hasta, hoy).filter((c) => c.fecha >= hoy).sort(porFecha);
  const deHoy  = cobros.filter((c) => c.estado === 'hoy');

  return {
    titulo:  `Próximos cobros a ${dias} días`,
    archivo: `proximos-cobros_${hoy}_${dias}-dias`,
    filtros: [`Del ${formatFecha(hoy)} al ${formatFecha(hasta)}`],
    resumen: [
      { titulo: 'Por cobrar', valor: sumar(cobros), tipo: 'monto', detalle: cantidad(cobros.length, 'cobro', 'cobros') },
      { titulo: 'Vence hoy',  valor: sumar(deHoy),  tipo: 'monto', detalle: cantidad(deHoy.length, 'cobro', 'cobros') },
    ],
    tablas: [{
      titulo: 'Cobros por fecha',
      columnas: [
        fecha('Fecha de cobro'), numero('Faltan (días)'), texto('Cliente'), texto('Teléfono'), texto('Placa'),
        texto('Periodo'), monto('Monto'),
      ],
      filas: cobros.map((c) => [
        c.fecha, daysUntil(c.fecha, hoy), c.cliente, c.telefono, c.placa, c.periodo, c.monto,
      ]),
      vacia: 'No hay cobros en esos días.',
    }],
    notas: ['No incluye cobros atrasados: están en su propio reporte.'],
  };
}

// ─── 4. HISTORIAL DE PAGOS ───────────────────────────────────

export interface FiltroPagos {
  desde: string; // ISO, '' = sin límite
  hasta: string;
  texto: string; // cliente, placa o quien registró
  medio: MedioPago | 'no-registrado' | '';
}

export function filtrarPagos(pagos: Pago[], { desde, hasta, texto: buscado, medio }: FiltroPagos): Pago[] {
  const s = buscado.trim().toLowerCase();
  return pagos
    .filter((p) =>
      (!desde || p.fechaPago >= desde) &&
      (!hasta || p.fechaPago <= hasta) &&
      (!medio || (p.medioPago ?? 'no-registrado') === medio) &&
      [p.clienteNombre, p.placa, p.registradoPor].some((v) => v.toLowerCase().includes(s))
    )
    .sort((a, b) => b.fechaPago.localeCompare(a.fechaPago));
}

export const medioDe = (p: Pago) => (p.medioPago ? labelMedioPago(p.medioPago) : 'No registrado');

export function textoRango(desde: string, hasta: string): string {
  if (desde && hasta) return `Del ${formatFecha(desde)} al ${formatFecha(hasta)}`;
  if (desde) return `Desde el ${formatFecha(desde)}`;
  if (hasta) return `Hasta el ${formatFecha(hasta)}`;
  return 'Todas las fechas';
}

export function reporteHistorial(pagos: Pago[], filtro: FiltroPagos, hoy = todayISO()): Reporte {
  const lista    = filtrarPagos(pagos, filtro);
  const vigentes = lista.filter((p) => !p.anulado);
  const anulados = lista.filter((p) => p.anulado);
  const medios   = [...new Set(vigentes.map(medioDe))].sort();

  return {
    titulo:  'Historial de pagos',
    archivo: `pagos_${filtro.desde || 'inicio'}_a_${filtro.hasta || hoy}`,
    filtros: [
      textoRango(filtro.desde, filtro.hasta),
      ...(filtro.texto.trim() ? [`Búsqueda: ${filtro.texto.trim()}`] : []),
      ...(filtro.medio
        ? [`Medio de pago: ${filtro.medio === 'no-registrado' ? 'No registrado' : labelMedioPago(filtro.medio)}`]
        : []),
    ],
    resumen: [
      { titulo: 'Total recibido', valor: sumarPagos(lista), tipo: 'monto', detalle: cantidad(vigentes.length, 'pago', 'pagos') },
      ...medios.map((titulo) => {
        const del = vigentes.filter((p) => medioDe(p) === titulo);
        return { titulo, valor: sumarPagos(del), tipo: 'monto' as const, detalle: cantidad(del.length, 'pago', 'pagos') };
      }),
      ...(anulados.length > 0
        ? [{ titulo: 'Anulados', valor: anulados.length, tipo: 'numero' as const, detalle: 'no suman en los totales' }]
        : []),
    ],
    tablas: [{
      titulo: 'Pagos',
      columnas: [
        fecha('Fecha de pago'), texto('Cliente'), texto('Placa'), fecha('Cobro que cubre'), texto('Medio'),
        texto('Referencia'), texto('Registrado por'), texto('Estado'), texto('Motivo de anulación'), monto('Monto'),
      ],
      filas: lista.map((p) => [
        p.fechaPago, p.clienteNombre, p.placa, p.vencimiento ?? null, medioDe(p), p.referencia ?? null,
        p.registradoPor, p.anulado ? 'Anulado' : 'Vigente', p.motivoAnulacion ?? null, p.monto,
      ]),
      vacia: 'No hay pagos que coincidan con los filtros.',
    }],
    notas: anulados.length > 0
      ? ['La lista incluye pagos anulados con su monto original. El total recibido no los suma.']
      : [],
  };
}

// ─── 5. ESTADO DE CUENTA ─────────────────────────────────────

export function estadoDeCuenta(
  cliente: Cliente,
  pagos: Pago[],
  desde: string,
  hasta: string,
  hoy = todayISO()
): Reporte {
  const recibidos = filtrarPagos(pagos, { desde, hasta, texto: '', medio: '' })
    .filter((p) => p.clienteId === cliente.id && !p.anulado);
  const pendientes = cobrosPendientes([cliente], hoy, hoy).sort(porFecha);
  const atrasados  = pendientes.filter((c) => c.estado === 'atrasado');

  const proximo = (a: Alquiler) =>
    calcularVencimientos(a.proximoPago, a.periodo, contarVencidos(a, hoy) + 2).find((f) => f > hoy)!;

  return {
    titulo:  `Estado de cuenta: ${cliente.nombre}`,
    archivo: `estado-de-cuenta_${slug(cliente.nombre)}_${hoy}`,
    filtros: [`Pagos: ${textoRango(desde, hasta).toLowerCase()}`, `Saldo al ${formatFecha(hoy)}`],
    resumen: [
      {
        titulo: 'Saldo pendiente', valor: sumar(pendientes), tipo: 'monto',
        detalle: pendientes.length === 0 ? 'al día' :
          `${cantidad(atrasados.length, 'cobro atrasado', 'cobros atrasados')}` +
          (pendientes.length > atrasados.length ? ' y lo que vence hoy' : ''),
      },
      {
        titulo: 'Pagado en el rango', valor: sumarPagos(recibidos), tipo: 'monto',
        detalle: cantidad(recibidos.length, 'pago', 'pagos'),
      },
    ],
    tablas: [
      {
        titulo: 'Cobros pendientes',
        columnas: [fecha('Fecha de cobro'), texto('Placa'), texto('Periodo'), texto('Estado'), monto('Monto')],
        filas: pendientes.map((c) => [c.fecha, c.placa, c.periodo, ESTADOS_MES[c.estado], c.monto]),
        vacia: 'No tiene cobros pendientes.',
      },
      {
        titulo: 'Pagos recibidos',
        columnas: [
          fecha('Fecha de pago'), texto('Placa'), fecha('Cobro que cubre'), texto('Medio'), texto('Referencia'), monto('Monto'),
        ],
        filas: recibidos.map((p) => [
          p.fechaPago, p.placa, p.vencimiento ?? null, medioDe(p), p.referencia ?? null, p.monto,
        ]),
        vacia: 'No hay pagos en ese rango.',
      },
      {
        titulo: 'Alquileres activos',
        columnas: [texto('Placa'), texto('Periodo'), fecha('Siguiente cobro después de hoy'), monto('Monto')],
        filas: alquileresActivos(cliente).map((a) => [a.placa, labelPeriodo(a.periodo), proximo(a), a.monto]),
        vacia: 'No tiene alquileres activos.',
      },
    ],
    notas: ['Documento informativo. No es una factura electrónica.'],
  };
}

function slug(nombre: string): string {
  return nombre
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente';
}
