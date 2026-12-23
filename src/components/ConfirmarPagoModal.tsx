/**
 * COMPONENTE: ConfirmarPagoModal
 * ================================
 * Registro de un pago en dos pasos:
 *   1. Escoger: viene marcado solo el vehículo más urgente. Los otros del mismo
 *      cliente se pueden incluir, y cada uno puede pagar varios periodos.
 *   2. Confirmar: resumen de lo que se va a guardar.
 *
 * El padre lo monta al abrirlo y lo desmonta al cerrarlo, así que el estado
 * siempre empieza limpio.
 *
 * Props:
 * - cliente: el cliente que paga, con al menos un alquiler activo
 * - registradoPor: email del usuario activo
 * - onClose: cierra sin registrar
 * - onConfirmar: registra el pago; devuelve un mensaje si falló, o null
 */

import { useEffect, useRef, useState } from 'react';
import '../css/Components.css';
import '../css/ConfirmarPagoModal.css';
import type { Alquiler, Cliente, MedioPago, PagoSolicitud } from '../models/Types';
import { formatMonto, formatFecha, labelMedioPago, labelVehiculo } from '../utils/Formatters';
import { calcularVencimientos, daysUntil, todayISO } from '../utils/DateUtils';
import { contarCobros, contarVencidos, estadoCobro } from '../utils/Calculos';
import { PeriodoBadge } from './Uicomponents';

const MAX_PERIODOS = 52;
const MEDIOS: MedioPago[] = ['efectivo', 'sinpe', 'transferencia', 'otro'];

interface ConfirmarPagoModalProps {
  cliente: Cliente;
  registradoPor: string;
  onClose: () => void;
  onConfirmar: (solicitud: PagoSolicitud) => Promise<string | null>;
}

function textoEstado(alquiler: Alquiler): string {
  const { proximoPago, periodo } = alquiler;
  const estado = estadoCobro(proximoPago, periodo);
  if (estado === 'hoy')     return 'Vence hoy';
  if (estado !== 'vencido') return `Al día. Próximo cobro: ${formatFecha(proximoPago)}`;

  const vencidos = contarVencidos(alquiler);
  const hoy      = todayISO();
  return `Debe ${vencidos} ${vencidos === 1 ? 'periodo' : 'periodos'} desde el ${formatFecha(proximoPago)}` +
    (contarCobros(alquiler, hoy, hoy) ? ' y otro vence hoy' : '');
}

export default function ConfirmarPagoModal({
  cliente, registradoPor, onClose, onConfirmar,
}: ConfirmarPagoModalProps) {
  // Copia al abrir: se paga lo que el usuario vio, aunque los datos se recarguen
  const [activos] = useState(() =>
    cliente.alquileres
      .filter((a) => a.estado === 'activo')
      .sort((a, b) => a.proximoPago.localeCompare(b.proximoPago))
  );
  const [periodos, setPeriodos] = useState<Record<string, number>>(
    () => (activos[0] ? { [activos[0].placa]: 1 } : {}) // sin entrada = no incluido
  );
  const [medioPago, setMedioPago]   = useState<MedioPago | ''>('');
  const [referencia, setReferencia] = useState('');
  const [paso, setPaso]             = useState<'escoger' | 'confirmar'>('escoger');
  const [listo, setListo]           = useState(false);
  const [guardando, setGuardando]   = useState(false);
  const [error, setError]           = useState<string | null>(null);
  // El estado tarda un render en actualizarse; el ref bloquea desde el primer clic
  const enCurso = useRef(false);

  // Un doble clic en "Continuar" no debe caer también en "Registrar pago"
  useEffect(() => {
    if (paso !== 'confirmar') return;
    const t = setTimeout(() => setListo(true), 600);
    return () => { clearTimeout(t); setListo(false); };
  }, [paso]);

  const seleccion = activos
    .filter((a) => periodos[a.placa])
    .map((a) => ({
      alquiler: a,
      fechas:   calcularVencimientos(a.proximoPago, a.periodo, periodos[a.placa]),
      subtotal: a.monto * periodos[a.placa],
    }));
  const total        = seleccion.reduce((s, x) => s + x.subtotal, 0);
  const adelantados  = seleccion.reduce(
    (n, x) => n + x.fechas.filter((f) => daysUntil(f) > 0).length, 0
  );

  function alternar(placa: string) {
    setPeriodos((prev) => {
      const next = { ...prev };
      if (next[placa]) delete next[placa];
      else next[placa] = 1;
      return next;
    });
  }

  function cambiarPeriodos(placa: string, delta: number) {
    setPeriodos((prev) => ({
      ...prev,
      [placa]: Math.min(MAX_PERIODOS, Math.max(1, prev[placa] + delta)),
    }));
  }

  function cerrar() {
    if (!enCurso.current) onClose();
  }

  async function registrar() {
    if (enCurso.current || !medioPago) return;
    enCurso.current = true;
    setGuardando(true);
    setError(null);
    const fallo = await onConfirmar({
      medioPago,
      referencia,
      items: seleccion.map(({ alquiler, fechas }) => ({
        placa:       alquiler.placa,
        monto:       alquiler.monto,
        proximoPago: alquiler.proximoPago,
        periodos:    fechas.length,
      })),
    });
    enCurso.current = false;
    if (fallo) {
      setError(fallo);
      setGuardando(false);
    } else {
      onClose();
    }
  }

  function renderVehiculo(a: Alquiler) {
    const incluido = periodos[a.placa];
    const fechas   = incluido ? calcularVencimientos(a.proximoPago, a.periodo, incluido) : [];
    return (
      <div key={a.placa} className={`pago-vehiculo ${incluido ? 'incluido' : ''}`}>
        <label className="pago-vehiculo-top">
          <input type="checkbox" checked={!!incluido} onChange={() => alternar(a.placa)} />
          <span className="plate-badge pago-placa">{a.placa}</span>
          <span className="pago-tipo">{labelVehiculo(a.tipoVehiculo)}</span>
          <PeriodoBadge periodo={a.periodo} />
          <span className="pago-monto">{formatMonto(a.monto)}</span>
        </label>
        <div className={`pago-estado ${estadoCobro(a.proximoPago, a.periodo) === 'vencido' ? 'vencido' : ''}`}>
          {textoEstado(a)}
        </div>
        {!!incluido && (
          <div className="pago-periodos">
            <span>Periodos a pagar</span>
            <button className="btn btn-outline btn-xs" aria-label={`Quitar un periodo a ${a.placa}`}
              disabled={incluido <= 1} onClick={() => cambiarPeriodos(a.placa, -1)}>−</button>
            <strong>{incluido}</strong>
            <button className="btn btn-outline btn-xs" aria-label={`Agregar un periodo a ${a.placa}`}
              disabled={incluido >= MAX_PERIODOS} onClick={() => cambiarPeriodos(a.placa, 1)}>+</button>
            <span className="pago-cubre">
              {fechas.length === 1
                ? `Cubre el ${formatFecha(fechas[0])}`
                : `Cubre del ${formatFecha(fechas[0])} al ${formatFecha(fechas[fechas.length - 1])}`}
            </span>
          </div>
        )}
      </div>
    );
  }

  const [principal, ...otros] = activos;

  return (
    <div className="modal-overlay" onClick={cerrar}>
      <div className="modal modal-md" role="dialog" aria-modal="true" aria-labelledby="pago-titulo"
        onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title" id="pago-titulo">
              {paso === 'escoger' ? 'Registrar pago' : '¿Confirmar este pago?'}
            </div>
            <div className="modal-sub">{cliente.nombre}</div>
          </div>
          <button className="close-btn" aria-label="Cerrar" onClick={cerrar} disabled={guardando}>✕</button>
        </div>

        <div className="modal-body">
          {paso === 'escoger' ? (
            <>
              {principal && renderVehiculo(principal)}
              {otros.length > 0 && (
                <>
                  <div className="pago-otros-titulo">
                    Este cliente tiene {otros.length === 1
                      ? 'otro vehículo. ¿Incluirlo en este pago?'
                      : `otros ${otros.length} vehículos. ¿Incluirlos en este pago?`}
                  </div>
                  {otros.map(renderVehiculo)}
                </>
              )}

              <div className="form-grid form-grid-2" style={{ marginTop: 16 }}>
                <div className="form-group">
                  <label className="form-label" htmlFor="pago-medio">Medio de pago <span>*</span></label>
                  <select id="pago-medio" className="form-select" value={medioPago}
                    onChange={(e) => setMedioPago(e.target.value as MedioPago | '')}>
                    <option value="">Escogé uno…</option>
                    {MEDIOS.map((m) => <option key={m} value={m}>{labelMedioPago(m)}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="pago-ref">Referencia (opcional)</label>
                  <input id="pago-ref" className="form-input" maxLength={60} value={referencia}
                    placeholder="Número de comprobante"
                    onChange={(e) => setReferencia(e.target.value)} />
                </div>
              </div>
            </>
          ) : (
            <>
              {seleccion.map(({ alquiler, fechas, subtotal }) => (
                <div key={alquiler.placa} className="pago-resumen-fila">
                  <div>
                    <span className="plate-badge pago-placa">{alquiler.placa}</span>
                    <div className="pago-resumen-fechas">
                      {fechas.length} {fechas.length === 1 ? 'periodo' : 'periodos'}: {fechas.map(formatFecha).join(', ')}
                    </div>
                  </div>
                  <strong>{formatMonto(subtotal)}</strong>
                </div>
              ))}
              <div className="pago-resumen-meta">
                {medioPago && labelMedioPago(medioPago)}
                {referencia.trim() && ` · Referencia ${referencia.trim()}`}
                {' · '}Registra: {registradoPor}
              </div>
            </>
          )}

          {adelantados > 0 && (
            <div className="pago-aviso">
              ⚠ {adelantados === 1 ? 'Un periodo todavía no vence' : `${adelantados} periodos todavía no vencen`}: se registrará como pago adelantado.
            </div>
          )}

          <div className="pago-total">
            <span>Total</span>
            <span>{formatMonto(total)}</span>
          </div>

          {error && <div className="pago-error" role="alert">⚠ {error}</div>}
        </div>

        <div className="modal-footer">
          {paso === 'escoger' ? (
            <>
              <button className="btn btn-ghost" onClick={cerrar}>Cancelar</button>
              <button className="btn btn-primary" disabled={seleccion.length === 0 || !medioPago}
                onClick={() => setPaso('confirmar')}>
                Continuar
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-ghost" disabled={guardando}
                onClick={() => { setError(null); setPaso('escoger'); }}>
                Volver
              </button>
              <button className="btn btn-success-solid" disabled={!listo || guardando} onClick={registrar}>
                {guardando ? 'Registrando…' : `✓ Registrar ${formatMonto(total)}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
