/**
 * COMPONENTE: EditarAlquilerModal
 * ================================
 * Edita un alquiler (incluida la placa y la próxima fecha de cobro) o lo
 * elimina. Se monta solo mientras está abierto. En uno suspendido la fecha no
 * se edita: se pide al reactivarlo.
 */

import { useState } from 'react';
import '../css/Components.css';
import '../css/EditarAlquilerModal.css';
import { ConfirmDialog } from './Uicomponents';
import { calcTarifa, formatFecha, formatMonto, labelVehiculo, labelContrato, labelPeriodo } from '../utils/Formatters';
import { editarAlquiler, eliminarAlquiler, type AlquilerCambios } from '../services/alquilerService';
import { mensajeDeError } from '../services/errores';
import '../css/ConfirmarPagoModal.css';
import type { Alquiler, TipoVehiculo, TipoContrato, PeriodoCobro } from '../models/Types';

interface EditarAlquilerModalProps {
  alquiler: Alquiler;
  clienteNombre: string;
  usuario: string;
  onClose: () => void;
  onGuardado: (placa: string) => void;
  onEliminado: () => void;
  /** Para refrescar los datos: lo que se ve puede estar desactualizado */
  onFallo: () => void;
}

export default function EditarAlquilerModal({
  alquiler, clienteNombre, usuario, onClose, onGuardado, onEliminado, onFallo,
}: EditarAlquilerModalProps) {
  const [form, setForm] = useState<AlquilerCambios>({
    placa:        alquiler.placa,
    tipoVehiculo: alquiler.tipoVehiculo,
    tipoContrato: alquiler.tipoContrato,
    periodo:      alquiler.periodo,
    monto:        alquiler.monto,
    proximoPago:  alquiler.proximoPago,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [confirmGuardar, setConfirmGuardar] = useState(false);
  const [confirmEliminar, setConfirmEliminar] = useState(false);

  function isModified(field: keyof AlquilerCambios): boolean {
    return form[field] !== alquiler[field];
  }
  const hayCambios = (Object.keys(form) as (keyof AlquilerCambios)[]).some(isModified);
  const valido     = !!form.placa.trim() && form.monto > 0 && !!form.proximoPago;

  // Recalcula monto cuando cambia tipo/contrato/periodo
  function update<K extends keyof AlquilerCambios>(field: K, value: AlquilerCambios[K]) {
    setForm(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'tipoVehiculo' || field === 'tipoContrato' || field === 'periodo') {
        next.monto = calcTarifa(next.tipoVehiculo, next.periodo, next.tipoContrato);
      }
      return next;
    });
  }

  async function ejecutar(accion: () => Promise<void>, alTerminar: () => void, siFalla: string) {
    setLoading(true);
    setError(null);
    setConfirmGuardar(false);
    setConfirmEliminar(false);
    try {
      await accion();
    } catch (err) {
      console.error(siFalla, err);
      setError(mensajeDeError(err, siFalla));
      setLoading(false);
      onFallo();
      return;
    }
    alTerminar();
  }

  const doGuardar = () => ejecutar(
    () => editarAlquiler(alquiler, form, usuario),
    () => onGuardado(form.placa.trim()),
    'No se pudieron guardar los cambios. Intentá de nuevo.'
  );
  const doEliminar = () => ejecutar(
    () => eliminarAlquiler(alquiler.placa, usuario),
    onEliminado,
    'No se pudo eliminar el alquiler. Intentá de nuevo.'
  );

  const cambioPeriodo = isModified('periodo');
  const tarifa        = calcTarifa(form.tipoVehiculo, form.periodo, form.tipoContrato);

  return (
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>

        <div className="modal-header">
          <div>
            <div className="modal-title">Editar alquiler</div>
            <div className="modal-sub">
              <span className="plate-badge" style={{ fontSize: 12, padding: '2px 8px' }}>
                {alquiler.placa}
              </span>
              {' '}· {clienteNombre}
            </div>
          </div>
          <button className="close-btn" onClick={onClose} disabled={loading}>✕</button>
        </div>

        <div className="modal-body">
          <div className="form-grid form-grid-2">

            {/* Placa */}
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="form-label" htmlFor="editar-placa">Placa</label>
              <input
                id="editar-placa"
                className={`form-input ${isModified('placa') ? 'modified' : ''}`}
                value={form.placa}
                disabled={loading}
                onChange={e => update('placa', e.target.value.toUpperCase())}
              />
              {isModified('placa') && (
                <span className="form-hint">
                  Para corregir una placa mal escrita. Los pagos anteriores se conservan en este alquiler.
                </span>
              )}
            </div>

            {/* Tipo de vehículo */}
            <div className="form-group">
              <label className="form-label">Tipo de vehículo</label>
              <select
                className={`form-select ${isModified('tipoVehiculo') ? 'modified' : ''}`}
                value={form.tipoVehiculo}
                disabled={loading}
                onChange={e => update('tipoVehiculo', e.target.value as TipoVehiculo)}
              >
                <option value="liviano">🚗 Liviano</option>
                <option value="moto">🏍 Moto</option>
                <option value="pesado">🚛 Pesado</option>
              </select>
            </div>

            {/* Contrato */}
            <div className="form-group">
              <label className="form-label">Contrato</label>
              <select
                className={`form-select ${isModified('tipoContrato') ? 'modified' : ''}`}
                value={form.tipoContrato}
                disabled={loading}
                onChange={e => update('tipoContrato', e.target.value as TipoContrato)}
              >
                <option value="diurno">☀ Diurno</option>
                <option value="nocturno">🌙 Nocturno</option>
                <option value="ambos">☀🌙 Ambos (x2)</option>
              </select>
            </div>

            {/* Periodo */}
            <div className="form-group">
              <label className="form-label">Periodo de cobro</label>
              <select
                className={`form-select ${isModified('periodo') ? 'modified' : ''}`}
                value={form.periodo}
                disabled={loading}
                onChange={e => update('periodo', e.target.value as PeriodoCobro)}
              >
                <option value="semanal">Semanal</option>
                <option value="quincenal">Quincenal</option>
                <option value="mensual">Mensual</option>
              </select>
              {/* Advertencia si cambia el periodo */}
              {cambioPeriodo && (
                <div className="periodo-warning">
                  ⚠ La próxima fecha de cobro no cambia sola. Revisá si hay que corregirla;
                  después del siguiente pago avanzará con el nuevo periodo.
                </div>
              )}
            </div>

            {/* Monto editable */}
            <div className="form-group">
              <label className="form-label">Monto (₡)</label>
              <input
                className={`form-input ${isModified('monto') ? 'modified' : ''}`}
                type="number"
                min={0}
                step={500}
                value={form.monto}
                disabled={loading}
                onChange={e => update('monto', Number(e.target.value))}
              />
              <span className="form-hint">
                Tarifa base calculada: {formatMonto(tarifa)}
              </span>
            </div>

            {/* Próxima fecha de cobro */}
            {alquiler.estado === 'activo' && (
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label" htmlFor="editar-fecha">Próxima fecha de cobro</label>
                <input
                  id="editar-fecha"
                  className={`form-input ${isModified('proximoPago') ? 'modified' : ''}`}
                  type="date"
                  value={form.proximoPago}
                  disabled={loading}
                  onChange={e => update('proximoPago', e.target.value)}
                />
                <span className="form-hint">
                  Avanza sola con cada pago. Cambiala solo para corregir un error: no registra ni anula pagos.
                </span>
              </div>
            )}
          </div>

          {/* Resumen de cambios */}
          {hayCambios && (
            <div className="changes-preview" style={{ marginTop: 16 }}>
              <div className="changes-preview-title">Cambios pendientes</div>
              {isModified('placa') && (
                <div>• Placa: <strong>{alquiler.placa}</strong> → <strong>{form.placa || '—'}</strong></div>
              )}
              {isModified('proximoPago') && (
                <div>• Próximo cobro: <strong>{formatFecha(alquiler.proximoPago)}</strong> → <strong>{formatFecha(form.proximoPago)}</strong></div>
              )}
              {isModified('tipoVehiculo') && (
                <div>• Vehículo: <strong>{labelVehiculo(alquiler.tipoVehiculo)}</strong> → <strong>{labelVehiculo(form.tipoVehiculo)}</strong></div>
              )}
              {isModified('tipoContrato') && (
                <div>• Contrato: <strong>{labelContrato(alquiler.tipoContrato)}</strong> → <strong>{labelContrato(form.tipoContrato)}</strong></div>
              )}
              {isModified('periodo') && (
                <div>• Periodo: <strong>{labelPeriodo(alquiler.periodo)}</strong> → <strong>{labelPeriodo(form.periodo)}</strong></div>
              )}
              {isModified('monto') && (
                <div>• Monto: <strong>{formatMonto(alquiler.monto)}</strong> → <strong>{formatMonto(form.monto)}</strong></div>
              )}
            </div>
          )}
          {error && <div className="pago-error" role="alert">⚠ {error}</div>}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          {/* Eliminar — lado izquierdo del footer */}
          <button
            className="btn btn-danger-soft"
            disabled={loading}
            onClick={() => setConfirmEliminar(true)}
          >
            🗑 Eliminar alquiler
          </button>

          {/* Cancelar y Guardar — lado derecho */}
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-ghost" onClick={onClose} disabled={loading}>
              Cancelar
            </button>
            <button
              className="btn btn-primary"
              disabled={!hayCambios || !valido || loading}
              onClick={() => setConfirmGuardar(true)}
            >
              {loading ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </div>

      {/* Confirmar guardar */}
      <ConfirmDialog
        open={confirmGuardar}
        icon="✏️"
        title="¿Guardar cambios?"
        msg={<>Se actualizará el alquiler de la placa <strong>{alquiler.placa}</strong>.</>}
        acceptLabel="Guardar"
        cancelLabel="Revisar"
        onAccept={doGuardar}
        onCancel={() => setConfirmGuardar(false)}
      />

      {/* Confirmar eliminar — más severo */}
      <ConfirmDialog
        open={confirmEliminar}
        icon="🗑"
        title="¿Eliminar alquiler?"
        msg={<>Se eliminará permanentemente el alquiler de la placa <strong>{alquiler.placa}</strong> de <strong>{clienteNombre}</strong>. El historial de pagos se conserva.</>}
        acceptLabel="Sí, eliminar"
        cancelLabel="Cancelar"
        danger
        onAccept={doEliminar}
        onCancel={() => setConfirmEliminar(false)}
      />
    </div>
  );
}