/**
 * COMPONENTE: ReactivarAlquilerModal
 * ==================================
 * Reactiva un alquiler suspendido pidiendo la nueva fecha de cobro.
 */

import { useRef, useState } from 'react';
import '../css/Components.css';
import '../css/ConfirmarPagoModal.css';
import { formatFecha, formatMonto, labelPeriodo } from '../utils/Formatters';
import { calcularProximaFechaUI, todayISO } from '../utils/DateUtils';
import { reactivarAlquiler } from '../services/alquilerService';
import { mensajeDeError } from '../services/errores';
import type { Alquiler } from '../models/Types';

interface ReactivarAlquilerModalProps {
  alquiler: Alquiler;
  usuario: string;
  onClose: () => void;
  onReactivado: () => Promise<void>;
}

export default function ReactivarAlquilerModal({
  alquiler, usuario, onClose, onReactivado,
}: ReactivarAlquilerModalProps) {
  const [fecha, setFecha]         = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError]         = useState<string | null>(null);

  const enviando = useRef(false); // bloquea clics repetidos antes del siguiente render

  const { placa, periodo, monto, proximoPago } = alquiler;
  const hoy = todayISO();

  async function guardar() {
    if (enviando.current || !fecha) return;
    enviando.current = true;
    setGuardando(true);
    setError(null);
    try {
      await reactivarAlquiler(placa, fecha, usuario);
    } catch (err) {
      console.error('Error reactivando alquiler:', err);
      setError(mensajeDeError(err, 'No se pudo reactivar el alquiler. Intentá de nuevo.'));
      setGuardando(false);
      enviando.current = false;
      return;
    }
    await onReactivado();
  }

  return (
    <div className="modal-overlay" onClick={guardando ? undefined : onClose}>
      <div className="modal modal-sm" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title">Reactivar alquiler</div>
            <div className="modal-sub">{placa} · {labelPeriodo(periodo)} · {formatMonto(monto)}</div>
          </div>
          <button className="close-btn" onClick={onClose} disabled={guardando} aria-label="Cerrar">✕</button>
        </div>

        <div className="modal-body">
          <div className="form-group">
            <label className="form-label" htmlFor="reactivar-fecha">
              Próxima fecha de cobro <span>*</span>
            </label>
            <input
              id="reactivar-fecha"
              className="form-input"
              type="date"
              value={fecha}
              disabled={guardando}
              onChange={(e) => setFecha(e.target.value)}
            />
            {fecha && (
              <span className="form-hint">
                Después se cobrará el {formatFecha(calcularProximaFechaUI(fecha, periodo))}.
              </span>
            )}
          </div>

          {fecha && fecha < hoy && (
            <div className="pago-aviso">⚠ Esa fecha ya pasó: el alquiler aparecerá como vencido.</div>
          )}
          {proximoPago < hoy && (
            <div className="pago-aviso">
              Antes de suspenderlo, el cobro estaba para el {formatFecha(proximoPago)}. Si quedó
              algo pendiente de esa fecha, la app no lo cobrará.
            </div>
          )}
          {error && <div className="pago-error" role="alert">⚠ {error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={guardando}>Cancelar</button>
          <button className="btn btn-primary" onClick={guardar} disabled={!fecha || guardando}>
            {guardando ? 'Guardando…' : 'Reactivar'}
          </button>
        </div>
      </div>
    </div>
  );
}
