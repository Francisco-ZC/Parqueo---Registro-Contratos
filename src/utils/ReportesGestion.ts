/**
 * REPORTES DE GESTIÓN
 * ===================
 * Cierre de caja, contratos, ingresos históricos y control de cambios. Usan la
 * misma forma que los de Reportes.ts, así que se muestran y exportan igual.
 */

import type { Cambio, Cliente, Pago, PeriodoCobro, TipoContrato, TipoVehiculo } from '../models/Types';
import { montosPorPeriodo, sumarPagos } from './Calculos';
import { alquilerDelPago } from './Clientes';
import { fechaISO, todayISO } from './DateUtils';
import { formatFecha, formatMonto, labelContrato, labelPeriodo, labelVehiculo } from './Formatters';
import {
  cantidad, fecha, medioDe, monto, nombreMes, numero, texto, textoRango, type Reporte, type Tabla,
} from './Reportes';

const enRango = (iso: string | undefined, desde: string, hasta: string) => !!iso && iso >= desde && iso <= hasta;

/** Sin los íconos que usa la pantalla: el PDF no los puede escribir. */
const contrato = (tipo: TipoContrato) => labelContrato(tipo).replace(/[^\p{L} ]/gu, '').trim();

/** Agrupa y suma pagos, del monto mayor al menor. */
function agrupar(pagos: Pago[], clave: (p: Pago) => string): [string, number, number][] {
  const grupos = new Map<string, Pago[]>();
  for (const p of pagos) grupos.set(clave(p), [...(grupos.get(clave(p)) ?? []), p]);
  return [...grupos]
    .map(([k, del]): [string, number, number] => [k, del.length, sumarPagos(del)])
    .sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0]));
}

function tablaGrupos(titulo: string, columna: string, filas: [string, number, number][]): Tabla {
  return { titulo, columnas: [texto(columna), numero('Pagos'), monto('Monto')], filas, vacia: 'No hay pagos en esas fechas.' };
}

// ─── CIERRE DE CAJA ──────────────────────────────────────────

export function cierreDeCaja(pagos: Pago[], desde: string, hasta: string): Reporte {
  const lista = pagos
    .filter((p) => !p.anulado && enRango(p.fechaPago, desde, hasta))
    .sort((a, b) => a.fechaPago.localeCompare(b.fechaPago) || a.clienteNombre.localeCompare(b.clienteNombre));
  // Ya se habían cobrado en un cierre anterior: ese cierre ahora da menos
  const deOtroDia = pagos.filter((p) =>
    p.anulado && enRango(p.anuladoEn, desde, hasta) && !enRango(p.fechaPago, desde, hasta));

  return {
    titulo:  'Cierre de caja',
    archivo: `cierre-de-caja_${desde}${hasta !== desde ? `_a_${hasta}` : ''}`,
    filtros: [desde === hasta ? formatFecha(desde) : textoRango(desde, hasta)],
    resumen: [
      { titulo: 'Total registrado', valor: sumarPagos(lista), tipo: 'monto', detalle: cantidad(lista.length, 'pago', 'pagos') },
      ...agrupar(lista, medioDe).map(([titulo, n, valor]) => ({
        titulo, valor, tipo: 'monto' as const, detalle: cantidad(n, 'pago', 'pagos'),
      })),
    ],
    tablas: [
      tablaGrupos('Por persona que registró', 'Registrado por', agrupar(lista, (p) => p.registradoPor)),
      {
        titulo: 'Pagos del cierre',
        columnas: [
          fecha('Fecha de pago'), texto('Cliente'), texto('Placa'), texto('Medio'), texto('Referencia'),
          texto('Registrado por'), monto('Monto'),
        ],
        filas: lista.map((p) => [
          p.fechaPago, p.clienteNombre, p.placa, medioDe(p), p.referencia ?? null, p.registradoPor, p.monto,
        ]),
        vacia: 'No hay pagos en esas fechas.',
      },
    ],
    notas: [
      'Los pagos anulados no se incluyen.',
      ...(deOtroDia.length > 0 ? [
        `En estas fechas se ${deOtroDia.length === 1 ? 'anuló' : 'anularon'} ` +
        `${cantidad(deOtroDia.length, 'pago', 'pagos')} de otros días por ` +
        `${formatMonto(deOtroDia.reduce((s, p) => s + p.monto, 0))}. El cierre de esos días cambió.`,
      ] : []),
    ],
  };
}

// ─── CONTRATOS VIGENTES ──────────────────────────────────────

/** Cobros promedio por mes: un año tiene 52 semanas, 24 quincenas y 12 meses. */
const COBROS_POR_MES: Record<PeriodoCobro, number> = { semanal: 52 / 12, quincenal: 2, mensual: 1 };

export function contratosVigentes(clientes: Cliente[], hoy = todayISO()): Reporte {
  const filas = clientes
    .flatMap((c) => c.alquileres.map((a) => ({ c, a })))
    .sort((x, y) =>
      x.a.estado.localeCompare(y.a.estado) || x.c.nombre.localeCompare(y.c.nombre) || x.a.placa.localeCompare(y.a.placa));
  const activos     = filas.filter(({ a }) => a.estado === 'activo').map(({ a }) => a);
  const suspendidos = filas.length - activos.length;

  return {
    titulo:  'Contratos vigentes',
    archivo: `contratos_${hoy}`,
    filtros: [`Al ${formatFecha(hoy)}`],
    resumen: [
      { titulo: 'Activos', valor: activos.length, tipo: 'numero' },
      { titulo: 'Suspendidos', valor: suspendidos, tipo: 'numero' },
      ...montosPorPeriodo(activos).map(({ periodo, monto: valor }) => ({
        titulo: `Monto ${labelPeriodo(periodo).toLowerCase()}`, valor, tipo: 'monto' as const,
        detalle: cantidad(activos.filter((a) => a.periodo === periodo).length, 'contrato', 'contratos'),
      })),
      {
        titulo: 'Ingreso mensual estimado', tipo: 'monto', detalle: 'promedio, si todos pagan',
        valor: Math.round(activos.reduce((s, a) => s + a.monto * COBROS_POR_MES[a.periodo], 0)),
      },
    ],
    tablas: [{
      titulo: 'Contratos',
      columnas: [
        texto('Cliente'), texto('Teléfono'), texto('Placa'), texto('Vehículo'), texto('Contrato'), texto('Periodo'),
        texto('Estado'), fecha('Próximo cobro'), monto('Monto'),
      ],
      filas: filas.map(({ c, a }) => [
        c.nombre, c.telefono ?? null, a.placa, labelVehiculo(a.tipoVehiculo), contrato(a.tipoContrato), labelPeriodo(a.periodo),
        a.estado === 'activo' ? 'Activo' : 'Suspendido', a.estado === 'activo' ? a.proximoPago : null, a.monto,
      ]),
      vacia: 'No hay contratos.',
    }],
    notas: ['El ingreso estimado usa 52 semanas, 24 quincenas y 12 meses por año. No es lo que se cobrará en un mes en particular.'],
  };
}

// ─── INGRESOS HISTÓRICOS ─────────────────────────────────────

export function aniosConPagos(pagos: Pago[]): number[] {
  return [...new Set(pagos.filter((p) => !p.anulado).map((p) => Number(p.fechaPago.slice(0, 4))))].sort((a, b) => b - a);
}

/** `anio` null = los últimos 12 meses, incluido el actual. */
export function ingresosHistoricos(
  clientes: Cliente[], pagos: Pago[], anio: number | null, hoy = todayISO()
): Reporte {
  const [y, m]   = hoy.split('-').map(Number);
  const inicio   = anio === null ? new Date(y, m - 12, 1) : new Date(anio, 0, 1);
  const actual   = hoy.slice(0, 7);
  const meses    = Array.from({ length: 12 }, (_, i) =>
    fechaISO(new Date(inicio.getFullYear(), inicio.getMonth() + i, 1)).slice(0, 7)).filter((x) => x <= actual);
  const vigentes = pagos.filter((p) => !p.anulado);
  const del      = (mes: string) => vigentes.filter((p) => p.fechaPago.startsWith(mes));
  const lista    = vigentes.filter((p) => meses.includes(p.fechaPago.slice(0, 7)));

  const filas = meses.map((mes) => {
    const anterior = del(`${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}`);
    return { mes, n: del(mes).length, total: sumarPagos(del(mes)), anterior: anterior.length ? sumarPagos(anterior) : null };
  });
  // El mes actual está incompleto: bajaría el promedio
  const completos = filas.filter((f) => f.mes < actual && f.n > 0);

  const alquilerDe = (p: Pago) => alquilerDelPago(p, clientes);
  const vehiculo   = (p: Pago) => { const a = alquilerDe(p); return a ? labelVehiculo(a.tipoVehiculo) : 'Sin identificar'; };
  const periodo    = (p: Pago) => { const x = p.periodo ?? alquilerDe(p)?.periodo; return x ? labelPeriodo(x) : 'Sin identificar'; };
  const nombre     = anio === null ? 'últimos 12 meses' : String(anio);

  return {
    titulo:  `Ingresos: ${nombre}`,
    archivo: `ingresos_${anio ?? `12-meses_${actual}`}`,
    filtros: [`De ${nombreMes(meses[0])} a ${nombreMes(meses[meses.length - 1])}`],
    resumen: [
      { titulo: 'Total recibido', valor: sumarPagos(lista), tipo: 'monto', detalle: cantidad(lista.length, 'pago', 'pagos') },
      ...(completos.length > 0 ? [{
        titulo: 'Promedio por mes', tipo: 'monto' as const,
        valor: Math.round(completos.reduce((s, f) => s + f.total, 0) / completos.length),
        detalle: `${cantidad(completos.length, 'mes completo', 'meses completos')} con pagos`,
      }] : []),
    ],
    grafico: {
      titulo: 'Dinero recibido por mes',
      puntos: filas.map((f) => ({ etiqueta: nombreMes(f.mes), valor: f.total })),
    },
    tablas: [
      {
        titulo: 'Por mes',
        columnas: [
          texto('Mes'), numero('Pagos'), monto('Mismo mes, año anterior'),
          { titulo: 'Cambio', tipo: 'porcentaje' }, monto('Recibido'),
        ],
        filas: filas.map((f) => [
          nombreMes(f.mes), f.n, f.anterior, f.anterior && f.mes < actual ? f.total / f.anterior - 1 : null, f.total,
        ]),
        vacia: 'No hay meses para mostrar.',
      },
      tablaGrupos('Por tipo de vehículo', 'Vehículo', agrupar(lista, vehiculo)),
      tablaGrupos('Por periodo de cobro', 'Periodo', agrupar(lista, periodo)),
    ],
    notas: [
      ...(meses.includes(actual) ? [`${nombreMes(actual)} todavía no termina: no entra en el promedio ni en el cambio.`] : []),
      'El tipo de vehículo sale del alquiler actual. "Sin identificar" son pagos de alquileres que ya no existen.',
    ],
  };
}

// ─── ANULACIONES Y CAMBIOS ───────────────────────────────────

const ACCIONES: Record<Cambio['accion'], string> = {
  editar: 'Editado', suspender: 'Suspendido', reactivar: 'Reactivado',
  eliminar: 'Eliminado', archivar: 'Archivado', restaurar: 'Restaurado',
};

const CAMPOS: Record<string, string> = {
  placa: 'Placa', tipoVehiculo: 'Vehículo', tipoContrato: 'Contrato', periodo: 'Periodo',
  monto: 'Monto', proximoPago: 'Próximo cobro', nombre: 'Nombre',
};

function valorCampo(campo: string, v: unknown): string {
  if (v === undefined || v === null) return '—';
  if (campo === 'monto') return formatMonto(Number(v));
  if (campo === 'proximoPago') return formatFecha(String(v));
  if (campo === 'tipoVehiculo') return labelVehiculo(v as TipoVehiculo);
  if (campo === 'tipoContrato') return contrato(v as TipoContrato);
  if (campo === 'periodo') return labelPeriodo(v as PeriodoCobro);
  return String(v);
}

/** El estado y el archivado ya se leen en la columna Acción. */
export function detalleCambio({ accion, antes, despues }: Pick<Cambio, 'accion' | 'antes' | 'despues'>): string {
  return Object.keys(CAMPOS)
    .filter((c) => c in antes || c in despues)
    .map((c) => {
      if (accion === 'eliminar')  return `${CAMPOS[c]}: ${valorCampo(c, antes[c])}`;
      if (accion === 'suspender') return `${CAMPOS[c]} al suspender: ${valorCampo(c, antes[c])}`;
      return `${CAMPOS[c]}: de ${valorCampo(c, antes[c])} a ${valorCampo(c, despues[c])}`;
    })
    .join('; ');
}

export function anulacionesYCambios(
  clientes: Cliente[], pagos: Pago[], cambios: Cambio[], desde: string, hasta: string
): Reporte {
  const anulados = pagos
    .filter((p) => p.anulado && enRango(p.anuladoEn, desde, hasta))
    .sort((a, b) => b.anuladoEn!.localeCompare(a.anuladoEn!));
  const lista = cambios.filter((c) => enRango(c.fecha, desde, hasta));
  const nombres = new Map(clientes.map((c) => [c.id, c.nombre]));
  // Un cliente eliminado solo conserva su nombre en el historial
  for (const c of cambios) {
    if (c.entidad === 'cliente' && c.antes.nombre && !nombres.has(c.clienteId)) nombres.set(c.clienteId, String(c.antes.nombre));
  }

  return {
    titulo:  'Anulaciones y cambios',
    archivo: `anulaciones-y-cambios_${desde}_a_${hasta}`,
    filtros: [textoRango(desde, hasta)],
    resumen: [
      {
        titulo: 'Monto anulado', valor: anulados.reduce((s, p) => s + p.monto, 0), tipo: 'monto',
        detalle: cantidad(anulados.length, 'pago', 'pagos'),
      },
      { titulo: 'Cambios', valor: lista.length, tipo: 'numero', detalle: 'en alquileres y clientes' },
    ],
    tablas: [
      {
        titulo: 'Pagos anulados',
        columnas: [
          fecha('Anulado el'), texto('Cliente'), texto('Placa'), fecha('Pagado el'), texto('Motivo'),
          texto('Registrado por'), texto('Anulado por'), monto('Monto'),
        ],
        filas: anulados.map((p) => [
          p.anuladoEn!, p.clienteNombre, p.placa, p.fechaPago, p.motivoAnulacion ?? null, p.registradoPor,
          p.anuladoPor ?? null, p.monto,
        ]),
        vacia: 'No se anularon pagos en esas fechas.',
      },
      {
        titulo: 'Cambios',
        columnas: [
          fecha('Fecha'), texto('Hora'), texto('Cliente'), texto('Alquiler'), texto('Acción'), texto('Detalle'), texto('Usuario'),
        ],
        filas: lista.map((c) => [
          c.fecha, c.hora, nombres.get(c.clienteId) ?? 'Cliente eliminado', c.entidad === 'alquiler' ? c.entidadId : null,
          ACCIONES[c.accion], detalleCambio(c) || null, c.usuario,
        ]),
        vacia: 'No hubo cambios en esas fechas.',
      },
    ],
    notas: ['El historial empieza el 22 de diciembre de 2026. No incluye cambios de nombre, cédula, teléfono o correo.'],
  };
}
