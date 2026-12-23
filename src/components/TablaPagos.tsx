/**
 * COMPONENTE: TablaPagos
 * ======================
 * Lista de pagos para Reportes y para el detalle del cliente. Los anulados se
 * muestran tachados, con su motivo, y no se pueden anular otra vez.
 */

import '../css/Components.css';
import '../css/TablaPagos.css';
import { formatFecha, formatMonto, labelMedioPago } from '../utils/Formatters';
import { daysUntil } from '../utils/DateUtils';
import type { Pago } from '../models/Types';

interface TablaPagosProps {
  pagos: Pago[];
  mostrarCliente?: boolean;
  onAnular: (pago: Pago) => void;
}

export default function TablaPagos({ pagos, mostrarCliente = false, onAnular }: TablaPagosProps) {
  return (
    <div className="tabla-pagos">
      <table>
        <thead>
          <tr>
            {mostrarCliente && <th className="no-sort">Cliente</th>}
            <th className="no-sort">Placa</th>
            <th className="no-sort">Monto</th>
            <th className="no-sort">Fecha de pago</th>
            <th className="no-sort">Cobro que cubre</th>
            <th className="no-sort">Registrado por</th>
            <th className="no-sort" />
          </tr>
        </thead>
        <tbody>
          {pagos.map((p) => {
            const diasAtras = Math.abs(daysUntil(p.fechaPago));
            return (
              <tr key={p.id} className={`no-hover ${p.anulado ? 'pago-anulado' : ''}`}>
                {mostrarCliente && <td><div className="client-name">{p.clienteNombre}</div></td>}
                <td><span className="plate-badge pago-placa">{p.placa}</span></td>
                <td><span className="amount-highlight">{formatMonto(p.monto)}</span></td>
                <td>
                  <div className="pago-celda">{formatFecha(p.fechaPago)}</div>
                  <div className="pago-detalle">{diasAtras === 0 ? 'Hoy' : `Hace ${diasAtras}d`}</div>
                </td>
                <td>
                  <div className="pago-celda">{formatFecha(p.vencimiento)}</div>
                  {p.medioPago && (
                    <div className="pago-detalle">
                      {labelMedioPago(p.medioPago)}{p.referencia && ` · ${p.referencia}`}
                    </div>
                  )}
                </td>
                <td><div className="pago-detalle">{p.registradoPor}</div></td>
                <td>
                  {p.anulado ? (
                    <div className="pago-anulacion">
                      <span className="badge badge-gray">Anulado</span>
                      <div className="pago-detalle">
                        {formatFecha(p.anuladoEn)} · {p.anuladoPor}
                      </div>
                      <div className="pago-detalle">{p.motivoAnulacion}</div>
                    </div>
                  ) : (
                    <button className="btn btn-danger-soft btn-xs" onClick={() => onAnular(p)}>
                      Anular
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
