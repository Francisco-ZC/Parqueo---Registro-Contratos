/**
 * PÁGINA: ReportesPage
 * ====================
 * Cinco reportes con sus filtros. Los datos salen de utils/Reportes y se
 * muestran y exportan con ReporteVista, siempre con los mismos totales.
 */

import { useState } from 'react';
import '../css/Components.css';
import '../css/Reportes.css';
import ReporteVista from '../components/ReporteVista';
import TablaPagos from '../components/TablaPagos';
import { fechaISO, todayISO } from '../utils/DateUtils';
import {
  ESTADOS_MES, estadoDeCuenta, filtrarPagos, reporteAtrasados, reporteHistorial, reporteProximos, resumenDelMes,
  type EstadoMes, type FiltroPagos,
} from '../utils/Reportes';
import type { Cliente, Pago } from '../models/Types';

interface ReportesPageProps {
  clientes: Cliente[];
  pagos: Pago[];
  onBack: () => void;
  onAnularPago: (pago: Pago) => void;
}

const PESTANAS = {
  mes:       'Resumen del mes',
  atrasados: 'Atrasados',
  proximos:  'Próximos cobros',
  historial: 'Historial de pagos',
  cuenta:    'Estado de cuenta',
};
type Pestana = keyof typeof PESTANAS;

/** Primer día de cada rango rápido del historial. */
function rangosRapidos(hoy: string): [string, string][] {
  const lunes = new Date(hoy + 'T00:00:00');
  lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  return [['Todos', ''], ['Hoy', hoy], ['Esta semana', fechaISO(lunes)], ['Este mes', hoy.slice(0, 8) + '01']];
}

export default function ReportesPage({ clientes, pagos, onBack, onAnularPago }: ReportesPageProps) {
  const hoy = todayISO();
  const [pestana, setPestana] = useState<Pestana>('mes');
  const [mes, setMes]         = useState(hoy.slice(0, 7));
  const [estado, setEstado]   = useState<EstadoMes | null>(null);
  const [dias, setDias]       = useState(7);
  const [filtro, setFiltro]   = useState<FiltroPagos>({ desde: '', hasta: '', texto: '', medio: '' });
  const [clienteId, setClienteId] = useState('');
  const [rango, setRango]     = useState({ desde: hoy.slice(0, 5) + '01-01', hasta: hoy });

  const cambiarFiltro = (cambio: Partial<FiltroPagos>) => setFiltro((f) => ({ ...f, ...cambio }));
  const cliente  = clientes.find((c) => c.id === clienteId);
  const ordenados = [...clientes].sort((a, b) => a.nombre.localeCompare(b.nombre));

  return (
    <>
      <button className="back-btn" onClick={onBack}>← Volver al dashboard</button>

      <div className="filter-bar reporte-pestanas">
        {(Object.keys(PESTANAS) as Pestana[]).map((p) => (
          <button
            key={p}
            className={`filter-chip ${pestana === p ? 'active' : ''}`}
            aria-pressed={pestana === p}
            onClick={() => setPestana(p)}
          >
            {PESTANAS[p]}
          </button>
        ))}
      </div>

      {pestana === 'mes' && (
        <>
          <div className="reporte-controles">
            <label>
              Mes
              <input
                id="reporte-mes" type="month" className="form-input" value={mes}
                onChange={(e) => e.target.value && setMes(e.target.value)}
              />
            </label>
            <div className="filter-bar">
              {([null, ...Object.keys(ESTADOS_MES)] as (EstadoMes | null)[]).map((e) => (
                <button
                  key={e ?? 'todos'}
                  className={`filter-chip ${estado === e ? 'active' : ''}`}
                  onClick={() => setEstado(e)}
                >
                  {e ? ESTADOS_MES[e] : 'Todos'}
                </button>
              ))}
            </div>
          </div>
          <ReporteVista reporte={resumenDelMes(clientes, pagos, mes, estado, hoy)} />
        </>
      )}

      {pestana === 'atrasados' && <ReporteVista reporte={reporteAtrasados(clientes, hoy)} />}

      {pestana === 'proximos' && (
        <>
          <div className="reporte-controles">
            <div className="filter-bar">
              {[7, 15, 30].map((d) => (
                <button key={d} className={`filter-chip ${dias === d ? 'active' : ''}`} onClick={() => setDias(d)}>
                  {d} días
                </button>
              ))}
            </div>
          </div>
          <ReporteVista reporte={reporteProximos(clientes, dias, hoy)} />
        </>
      )}

      {pestana === 'historial' && (
        <>
          <div className="reporte-controles">
            <div className="filter-bar">
              {rangosRapidos(hoy).map(([nombre, desde]) => (
                <button
                  key={nombre}
                  className={`filter-chip ${filtro.desde === desde && !filtro.hasta ? 'active' : ''}`}
                  onClick={() => cambiarFiltro({ desde, hasta: '' })}
                >
                  {nombre}
                </button>
              ))}
            </div>
            <label>
              Desde
              <input type="date" className="form-input" value={filtro.desde} max={filtro.hasta || undefined}
                onChange={(e) => cambiarFiltro({ desde: e.target.value })} />
            </label>
            <label>
              Hasta
              <input type="date" className="form-input" value={filtro.hasta} min={filtro.desde || undefined}
                onChange={(e) => cambiarFiltro({ hasta: e.target.value })} />
            </label>
            <label>
              Medio de pago
              <select className="form-select" value={filtro.medio}
                onChange={(e) => cambiarFiltro({ medio: e.target.value as FiltroPagos['medio'] })}>
                <option value="">Todos</option>
                <option value="efectivo">Efectivo</option>
                <option value="sinpe">SINPE Móvil</option>
                <option value="transferencia">Transferencia</option>
                <option value="otro">Otro</option>
                <option value="no-registrado">No registrado</option>
              </select>
            </label>
            <label>
              Buscar
              <input id="reporte-buscar" className="form-input" placeholder="Cliente, placa o usuario" value={filtro.texto}
                onChange={(e) => cambiarFiltro({ texto: e.target.value })} />
            </label>
          </div>
          <ReporteVista reporte={reporteHistorial(pagos, filtro, hoy)}>
            <div className="table-card reporte-tabla">
              {filtrarPagos(pagos, filtro).length === 0 ? (
                <div className="empty-state"><div className="empty-sub">No hay pagos que coincidan con los filtros.</div></div>
              ) : (
                <TablaPagos pagos={filtrarPagos(pagos, filtro)} mostrarCliente onAnular={onAnularPago} />
              )}
            </div>
          </ReporteVista>
        </>
      )}

      {pestana === 'cuenta' && (
        <>
          <div className="reporte-controles">
            <label>
              Cliente
              <select id="reporte-cliente" className="form-select" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                <option value="">Elegí un cliente…</option>
                {ordenados.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}{c.archivado ? ' (archivado)' : ''}</option>
                ))}
              </select>
            </label>
            <label>
              Pagos desde
              <input type="date" className="form-input" value={rango.desde} max={rango.hasta || undefined}
                onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} />
            </label>
            <label>
              Hasta
              <input type="date" className="form-input" value={rango.hasta} min={rango.desde || undefined}
                onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} />
            </label>
          </div>
          {cliente
            ? <ReporteVista reporte={estadoDeCuenta(cliente, pagos, rango.desde, rango.hasta, hoy)} />
            : <div className="table-card"><div className="empty-state"><div className="empty-sub">Elegí un cliente para ver su estado de cuenta.</div></div></div>}
        </>
      )}
    </>
  );
}
