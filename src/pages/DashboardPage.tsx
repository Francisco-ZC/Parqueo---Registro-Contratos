/**
 * PÁGINA: DashboardPage
 * =====================
 * Vista principal del sistema. Muestra la tabla de todos los clientes
 * con sus alquileres activos, ordenada por próxima fecha de pago.
 *
 * CÁLCULOS: estados y totales salen de utils/Calculos. Las tarjetas cuentan
 * las mismas filas que muestra la tabla, así que siempre coinciden.
 *
 * ORDENAMIENTO:
 * - Por defecto: proximoPago ASC (los más urgentes arriba)
 * - Click en columna: cambia la columna y alterna ASC/DESC
 *
 * Props:
 * - clientes: lista completa de clientes con sus alquileres
 * - onClienteClick: navega a la vista de detalle del cliente
 * - onNuevoCliente: abre el modal de registro
 * - onConfirmarPago: abre el modal de confirmación de pago
 * - onVerReportes: navega a la vista de reportes
 */

import { useState } from 'react';
import '../css/Components.css';
import '../css/DashboardPage.css';
import { StatusBadge, PeriodoBadge } from '../components/Uicomponents';
import { formatMonto, formatFecha, getInitials } from '../utils/Formatters';
import { daysUntil } from '../utils/DateUtils';
import { calcularFila, filtrarPorTiempo, resumirCobros, sumarPagos } from '../utils/Calculos';
import type { Cliente, ClienteRow, EstadoCobro, Pago } from '../models/Types';

interface DashboardPageProps {
  clientes: Cliente[];
  pagos: Pago[] | null; // null si no se pudieron cargar
  onClienteClick: (cliente: Cliente) => void;
  onNuevoCliente: () => void;
  onConfirmarPago: (cliente: Cliente) => void;
  onVerReportes: () => void;
}

type SortCol = 'nombre' | 'proximoPago' | 'monto' | 'periodo';
type SortDir = 'asc' | 'desc';

function textoDias(dias: number): string {
  if (dias === 0) return 'Hoy';
  const n = Math.abs(dias);
  return `${dias < 0 ? 'Hace' : 'En'} ${n} ${n === 1 ? 'día' : 'días'}`;
}

export default function DashboardPage({
  clientes,
  pagos,
  onClienteClick,
  onNuevoCliente,
  onConfirmarPago,
  onVerReportes,
}: DashboardPageProps) {
  const [search, setSearch]   = useState('');
  const [verArchivados, setVerArchivados] = useState(false);
  const [sortCol, setSortCol] = useState<SortCol>('proximoPago');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  // ── Cálculos ──
  const vigentes   = clientes.filter((c) => !c.archivado);
  const archivados = clientes.filter((c) => c.archivado);
  const filas   = vigentes.map((c) => calcularFila(c));
  const resumen = resumirCobros(vigentes);
  const contar  = (estado: EstadoCobro) => filas.filter((f) => f.estadoCobro === estado).length;
  const vencidos = contar('vencido');

  const valorOrden: Record<SortCol, (f: ClienteRow) => string | number> = {
    nombre:      (f) => f.nombre,
    proximoPago: (f) => f.urgente?.proximoPago ?? '9999-12-31', // sin activos, al final
    monto:       (f) => f.montos.reduce((s, m) => s + m.monto, 0),
    periodo:     (f) => f.montos.map((m) => m.periodo).join(),
  };

  // Si se restauró el último, se vuelve a la lista normal
  const viendoArchivados = verArchivados && archivados.length > 0;
  const rows = (viendoArchivados ? archivados.map((c) => calcularFila(c)) : filas)
    .filter((c) => {
      const s = search.toLowerCase();
      return (
        c.nombre.toLowerCase().includes(s) ||
        c.alquileres.some((a) => a.placa.toLowerCase().includes(s))
      );
    })
    .sort((a, b) => {
      const va = valorOrden[sortCol](a);
      const vb = valorOrden[sortCol](b);
      const dir = sortDir === 'asc' ? 1 : -1;

      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * dir;
      }
      return String(va).localeCompare(String(vb)) * dir;
    });

  function handleSort(col: SortCol) {
    if (sortCol === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortCol(col); setSortDir('asc'); }
  }

  function SortArrow({ col }: { col: SortCol }) {
    const active = sortCol === col;
    return (
      <span className={`sort-arrow ${active ? 'active' : ''}`}>
        {active && sortDir === 'desc' ? '↓' : '↑'}
      </span>
    );
  }

  return (
    <>
      {/* ── Stat cards ── */}
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-icon">💰</span>
          <div className="stat-label">Cobrado este mes</div>
          <div className="stat-value money">
            {pagos ? formatMonto(sumarPagos(filtrarPorTiempo(pagos, 'mes'))) : '—'}
          </div>
          <div className="stat-delta">
            {pagos ? 'pagos registrados desde el día 1' : 'no se pudieron cargar los pagos'}
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon">📅</span>
          <div className="stat-label">Por cobrar este mes</div>
          <div className="stat-value money">{formatMonto(resumen.porCobrarMes)}</div>
          <div className="stat-delta">desde hoy hasta fin de mes</div>
        </div>

        <div className="stat-card danger">
          <span className="stat-icon">🚨</span>
          <div className="stat-label">Vencido</div>
          <div className="stat-value money danger">{formatMonto(resumen.vencido)}</div>
          <div className="stat-delta">
            {vencidos} {vencidos === 1 ? 'cliente con pagos atrasados' : 'clientes con pagos atrasados'}
          </div>
        </div>

        <div className="stat-card warn">
          <span className="stat-icon">⏰</span>
          <div className="stat-label">Vence hoy</div>
          <div className="stat-value warn">{contar('hoy')}</div>
          <div className="stat-delta">clientes</div>
        </div>

        <div className="stat-card warn">
          <span className="stat-icon">⏳</span>
          <div className="stat-label">Por vencer</div>
          <div className="stat-value warn">{contar('por-vencer')}</div>
          <div className="stat-delta">clientes con el cobro cerca</div>
        </div>

        <div className="stat-card">
          <span className="stat-icon">👥</span>
          <div className="stat-label">Total clientes</div>
          <div className="stat-value">{vigentes.length}</div>
          <div className="stat-delta">
            {archivados.length > 0 ? `más ${archivados.length} archivado(s)` : 'registrados en el sistema'}
          </div>
        </div>
      </div>

      {/* ── Tabla ── */}
      <div className="table-card">
        <div className="table-header">
          <div className="table-header-left">
            <div className="table-title">{viendoArchivados ? 'Clientes archivados' : 'Clientes'}</div>
            <div className="search-box">
              <span className="search-icon">🔍</span>
              <input
                placeholder="Buscar por nombre o placa…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {archivados.length > 0 && (
              <button className="btn btn-ghost btn-sm" onClick={() => setVerArchivados(!viendoArchivados)}>
                {viendoArchivados ? 'Ver vigentes' : `Ver archivados (${archivados.length})`}
              </button>
            )}
            <button className="btn btn-outline btn-sm" onClick={onVerReportes}>
              📋 Reportes
            </button>
            <button className="btn btn-primary btn-sm" onClick={onNuevoCliente}>
              + Nuevo cliente
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🅿</div>
            <div className="empty-title">Sin resultados</div>
            <div className="empty-sub">
              No se encontraron clientes con ese criterio de búsqueda
            </div>
          </div>
        ) : (
          <div className="tabla-scroll">
          <table className="tabla-clientes">
            <thead>
              <tr>
                <th onClick={() => handleSort('nombre')} className={sortCol === 'nombre' ? 'sorted' : ''}>
                  Cliente <SortArrow col="nombre" />
                </th>
                <th className="no-sort">Alquileres</th>
                <th onClick={() => handleSort('periodo')} className={sortCol === 'periodo' ? 'sorted' : ''}>
                  Periodo <SortArrow col="periodo" />
                </th>
                <th onClick={() => handleSort('proximoPago')} className={sortCol === 'proximoPago' ? 'sorted' : ''}>
                  Próximo pago <SortArrow col="proximoPago" />
                </th>
                <th onClick={() => handleSort('monto')} className={sortCol === 'monto' ? 'sorted' : ''}>
                  Monto <SortArrow col="monto" />
                </th>
                <th className="no-sort" style={{ textAlign: 'center' }}>Estado</th>
                <th className="no-sort" />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const { urgente } = c;
                const dias = urgente ? daysUntil(urgente.proximoPago) : 0;
                const variosActivos = c.alquileres.filter((a) => a.estado === 'activo').length > 1;
                return (
                  <tr
                    key={c.id}
                    className={
                      c.estadoCobro === 'vencido' ? 'row-danger' :
                      c.estadoCobro === 'hoy' || c.estadoCobro === 'por-vencer' ? 'row-warn' : ''
                    }
                    onClick={() => onClienteClick(c)}
                  >
                    {/* Nombre */}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div
                          style={{
                            width: 32, height: 32, borderRadius: '50%',
                            background: 'var(--blue-mid)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontFamily: 'var(--font-head)', fontSize: 11, fontWeight: 700,
                            color: 'white', flexShrink: 0,
                          }}
                        >
                          {getInitials(c.nombre)}
                        </div>
                        <div>
                          <div className="client-name">{c.nombre}</div>
                          {c.cedula && <div className="client-sub">CC: {c.cedula}</div>}
                        </div>
                      </div>
                    </td>

                    {/* Alquileres (placas) */}
                    <td>
                      {c.alquileres.length === 0 ? (
                        <span className="badge badge-gray">Sin alquileres</span>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {c.alquileres.map((a) => (
                            <span key={a.placa}>
                              <span className="plate-badge" style={{ fontSize: 11, padding: '2px 7px' }}>
                                {a.placa}
                              </span>
                              {a.estado === 'suspendido' && (
                                <span className="badge badge-gray" style={{ marginLeft: 3 }}>Susp.</span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    {/* Periodo */}
                    <td>
                      {urgente
                        ? c.montos.map((m) => <div key={m.periodo}><PeriodoBadge periodo={m.periodo} /></div>)
                        : <span style={{ color: 'var(--text-4)' }}>—</span>
                      }
                    </td>

                    {/* Fecha */}
                    <td>
                      {urgente ? (
                        <>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>
                            {formatFecha(urgente.proximoPago)}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                            {textoDias(dias)}
                            {variosActivos && ` · ${urgente.placa}`}
                          </div>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-4)' }}>—</span>
                      )}
                    </td>

                    {/* Monto */}
                    <td>
                      {urgente
                        ? c.montos.map((m) => (
                            <div key={m.periodo} className="amount-highlight">{formatMonto(m.monto)}</div>
                          ))
                        : <span style={{ color: 'var(--text-4)' }}>—</span>
                      }
                    </td>

                    {/* Estado */}
                    <td style={{ textAlign: 'center' }}>
                      {urgente ? (
                        <StatusBadge
                          proximoPago={urgente.proximoPago}
                          periodo={urgente.periodo}
                        />
                      ) : (
                        <span className="badge badge-gray">Sin contrato</span>
                      )}
                    </td>

                    {/* Acción — stopPropagation para no activar onClienteClick */}
                    <td onClick={(e) => e.stopPropagation()}>
                      {urgente && (
                        <button
                          className="confirm-pay-btn"
                          onClick={() => onConfirmarPago(c)}
                        >
                          ✓ Confirmar pago
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Leyenda de colores */}
      <div className="table-legend">
        <div className="legend-item">
          <span className="legend-swatch danger" />
          Pago vencido
        </div>
        <div className="legend-item">
          <span className="legend-swatch warn" />
          Vence hoy o pronto: 2 días o menos en semanal, 6 en quincenal, 12 en mensual
        </div>
      </div>
    </>
  );
}