/**
 * COMPONENTE: AnularPagoModal
 * ===========================
 * Anula un pago con motivo obligatorio. Si se registró junto con otros periodos
 * del mismo vehículo, ofrece anularlos todos. Antes de confirmar muestra si la
 * fecha de cobro vuelve atrás.
 */

import { useRef, useState } from 'react';
import '../css/Components.css';
import '../css/ConfirmarPagoModal.css';
import { formatFecha, formatMonto } from '../utils/Formatters';
import { fechaTrasAnular, sumarPagos } from '../utils/Calculos';
import { anularPagos } from '../services/pagoService';
import { mensajeDeError } from '../services/errores';
import type { Alquiler, Pago } from '../models/Types';

interface AnularPagoModalProps {
  pago: Pago;
  /** Otros pagos vigentes del mismo vehículo, registrados en la misma operación */
  hermanos: Pago[];
  /** Alquiler actual del pago, o null si se eliminó */
  alquiler: Alquiler | null;
  usuario: string;
  onClose: () => void;
  onAnulado: (pagos: Pago[]) => void;
  /** Para refrescar los datos: lo que se ve puede estar desactualizado */
  onFallo: () => void;
}

export default function AnularPagoModal({
  pago, hermanos, alquiler, usuario, onClose, onAnulado, onFallo,
}: AnularPagoModalProps) {
  const [todos, setTodos]         = useState(false);
  const [motivo, setMotivo]       = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const enviando = useRef(false); // bloquea clics repetidos antes del siguiente render

  const pagos    = todos ? [pago, ...hermanos] : [pago];
  const activo   = alquiler?.estado === 'activo' ? alquiler : null;
  const nuevaFecha = activo && fechaTrasAnular(activo.proximoPago, pagos);
  const retrocede  = !!activo && nuevaFecha !== activo.proximoPago;

  async function anular() {
    if (enviando.current) return;
    enviando.current = true;
    setGuardando(true);
    setError(null);
    try {
      await anularPagos({
        pagoIds: pagos.map((p) => p.id),
        alquiler: activo && { placa: activo.placa, proximoPago: activo.proximoPago },
        motivo,
        usuario,
      });
    } catch (err) {
      console.error('Error anulando pago:', err);
      setError(mensajeDeError(err, 'No se pudo anular el pago. Intentá de nuevo.'));
      setGuardando(false);
      enviando.current = false;
      onFallo();
      return;
    }
    onAnulado(pagos);
  }

  return (
    <div className="modal-overlay" onClick={guardando ? undefined : onClose}>
      <div className="modal modal-md" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title">¿Anular este pago?</div>
            <div className="modal-sub">{pago.clienteNombre} · {pago.placa}</div>
          </div>
          <button className="close-btn" onClick={onClose} disabled={guardando} aria-label="Cerrar">✕</button>
        </div>

        <div className="modal-body">
          {pagos.map((p) => (
            <div className="pago-resumen-fila" key={p.id}>
              <span>
                Pagado el {formatFecha(p.fechaPago)}
                {p.vencimiento && <> · cubre el {formatFecha(p.vencimiento)}</>}
              </span>
              <strong>{formatMonto(p.monto)}</strong>
            </div>
          ))}

          {hermanos.length > 0 && (
            <label className="pago-vehiculo-top" style={{ marginTop: 14, flexWrap: 'nowrap', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={todos}
                disabled={guardando}
                onChange={(e) => setTodos(e.target.checked)}
              />
              {hermanos.length === 1
                ? 'Anular también el otro periodo registrado en esa misma operación'
                : `Anular también los otros ${hermanos.length} periodos registrados en esa misma operación`}
            </label>
          )}

          <div className="form-group" style={{ marginTop: 14 }}>
            <label className="form-label" htmlFor="anular-motivo">Motivo <span>*</span></label>
            <input
              id="anular-motivo"
              className="form-input"
              placeholder="Ej: se registró dos veces"
              maxLength={200}
              value={motivo}
              disabled={guardando}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>

          <div className="pago-aviso">
            {retrocede
              ? <>La próxima fecha de cobro de {activo.placa} volverá al <strong>{formatFecha(nuevaFecha)}</strong>.</>
              : activo
                ? <>La próxima fecha de cobro de {activo.placa} seguirá siendo el <strong>{formatFecha(activo.proximoPago)}</strong>. Si no es correcta, cambiala en «Editar» del alquiler.</>
                : 'El alquiler está suspendido o ya no existe: no cambia ninguna fecha de cobro.'}
          </div>
          <p className="form-hint">El pago sale de los totales, pero queda en el historial. No se puede deshacer.</p>
          {error && <div className="pago-error" role="alert">⚠ {error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={guardando}>Cancelar</button>
          <button
            className="btn btn-danger-soft"
            onClick={anular}
            disabled={guardando || motivo.trim().length < 3}
          >
            {guardando ? 'Anulando…' : `Anular ${formatMonto(sumarPagos(pagos))}`}
          </button>
        </div>
      </div>
    </div>
  );
}
