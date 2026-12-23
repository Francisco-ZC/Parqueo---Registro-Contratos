/**
 * COMPONENTE: ReporteVista
 * ========================
 * Muestra un Reporte y lo exporta. `children` reemplaza las tablas en pantalla
 * cuando hacen falta acciones por fila (por ejemplo, anular un pago).
 */

import { useRef, useState, type ReactNode } from 'react';
import '../css/Reportes.css';
import type { Reporte } from '../utils/Reportes';
import GraficoBarras from './GraficoBarras';
import { descargarReporte, formatCelda } from '../utils/ExportarReporte';

interface ReporteVistaProps {
  reporte: Reporte;
  children?: ReactNode;
}

export default function ReporteVista({ reporte, children }: ReporteVistaProps) {
  const [exportando, setExportando] = useState<'pdf' | 'xlsx' | null>(null);
  const [error, setError]           = useState<string | null>(null);
  const ocupado = useRef(false);

  async function exportar(formato: 'pdf' | 'xlsx') {
    if (ocupado.current) return;
    ocupado.current = true;
    setExportando(formato);
    setError(null);
    try {
      await descargarReporte(reporte, formato);
    } catch (err) {
      console.error('Error exportando reporte:', err);
      setError('No se pudo crear el archivo. Recargá la página e intentá de nuevo.');
    }
    ocupado.current = false;
    setExportando(null);
  }

  return (
    <>
      <div className="reporte-encabezado">
        <div>
          <div className="table-title">{reporte.titulo}</div>
          <div className="client-sub">{reporte.filtros.join(' · ')}</div>
        </div>
        <div className="reporte-exportar">
          <button className="btn btn-outline btn-sm" disabled={exportando !== null} onClick={() => exportar('pdf')}>
            {exportando === 'pdf' ? 'Creando…' : 'Descargar PDF'}
          </button>
          <button className="btn btn-outline btn-sm" disabled={exportando !== null} onClick={() => exportar('xlsx')}>
            {exportando === 'xlsx' ? 'Creando…' : 'Descargar Excel'}
          </button>
        </div>
      </div>
      {error && <div className="reporte-error" role="alert">⚠ {error}</div>}

      <div className="reporte-resumen">
        {reporte.resumen.map((r) => (
          <div className="reporte-tarjeta" key={r.titulo}>
            <div className="reporte-tarjeta-titulo">{r.titulo}</div>
            <div className="reporte-tarjeta-valor">{formatCelda(r.valor, r.tipo)}</div>
            {r.detalle && <div className="client-sub">{r.detalle}</div>}
          </div>
        ))}
      </div>

      {reporte.grafico && <GraficoBarras {...reporte.grafico} />}

      {children ?? reporte.tablas.map((t) => (
        <div className="table-card reporte-tabla" key={t.titulo}>
          <div className="table-header"><div className="table-title">{t.titulo}</div></div>
          {t.filas.length === 0 ? (
            <div className="empty-state"><div className="empty-sub">{t.vacia}</div></div>
          ) : (
            <div className="reporte-scroll">
              <table>
                <thead>
                  <tr>{t.columnas.map((c) => <th key={c.titulo} className={`no-sort dato-${c.tipo}`}>{c.titulo}</th>)}</tr>
                </thead>
                <tbody>
                  {t.filas.map((f, i) => (
                    <tr key={i} className="no-hover">
                      {f.map((v, j) => (
                        <td key={j} className={`dato-${t.columnas[j].tipo}`}>{formatCelda(v, t.columnas[j].tipo)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}

      {reporte.notas.map((n) => <p className="reporte-nota" key={n}>{n}</p>)}
    </>
  );
}
