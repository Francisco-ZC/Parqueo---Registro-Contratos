/**
 * PÁGINA: ClienteDetailPage — versión final
 * ==========================================
 * Integra EditarAlquilerModal para editar y eliminar alquileres.
 * El botón "Editar" en cada rental card abre el modal con los datos del alquiler.
 */

import { useState } from 'react';
import '../css/Components.css';
import '../css/ClienteDetailsPage.css';
import { ConfirmDialog, StatusBadge, PeriodoBadge } from '../components/Uicomponents';
import EditarClienteModal   from '../components/EditarClienteModal';
import AgregarAlquilerModal from '../components/AgregarAlquilerModal';
import EditarAlquilerModal  from '../components/EditarAlquilerModal';
import ReactivarAlquilerModal from '../components/ReactivarAlquilerModal';
import {
  formatMonto, formatFecha, getInitials, labelPeriodo, labelVehiculo, labelContrato,
} from '../utils/Formatters';
import { alquileresActivos, montosPorPeriodo, ultimoPago } from '../utils/Calculos';
import { suspenderAlquiler } from '../services/alquilerService';
import { mensajeDeError } from '../services/errores';
import type { Cliente, Alquiler, Pago, ToastType } from '../models/Types';

interface ClienteDetailPageProps {
  cliente: Cliente;
  pagos: Pago[] | null; // null si no se pudieron cargar
  onBack: () => void;
  onDatosActualizados: () => Promise<void>;
  addToast: (msg: string, type?: ToastType) => void;
}

function textoUltimoPago(pagos: Pago[] | null, alquiler: Alquiler): string {
  if (!pagos) return 'No disponible';
  const fecha = ultimoPago(pagos, alquiler);
  return fecha ? formatFecha(fecha) : 'Sin pagos';
}

export default function ClienteDetailPage({
  cliente, pagos, onBack, onDatosActualizados, addToast,
}: ClienteDetailPageProps) {
  const [alquilerASuspender, setAlquilerASuspender] = useState<Alquiler | null>(null);
  const [alquilerAReactivar, setAlquilerAReactivar] = useState<Alquiler | null>(null);
  const [alquilerAEditar, setAlquilerAEditar]     = useState<Alquiler | null>(null); // editar/eliminar
  const [showEditarCliente, setShowEditarCliente] = useState(false);
  const [showAgregar, setShowAgregar]             = useState(false);

  const initials   = getInitials(cliente.nombre);
  const montos     = montosPorPeriodo(alquileresActivos(cliente));

  async function doSuspender() {
    if (!alquilerASuspender) return;
    const { placa } = alquilerASuspender;
    setAlquilerASuspender(null);
    try {
      await suspenderAlquiler(placa);
      await onDatosActualizados();
      addToast(`Alquiler ${placa} suspendido.`, 'success');
    } catch (err) {
      console.error('Error suspendiendo alquiler:', err);
      addToast(mensajeDeError(err, 'No se pudo suspender el alquiler.'), 'error');
    }
  }

  return (
    <>
      <button className="back-btn" onClick={onBack}>← Volver al dashboard</button>

      {/* Hero */}
      <div className="detail-header">
        <div className="client-avatar-lg">{initials}</div>
        <div style={{ flex: 1 }}>
          <div className="detail-name">{cliente.nombre}</div>
          <div className="detail-meta">
            {cliente.cedula   && <span>🪪 {cliente.cedula}</span>}
            {cliente.telefono && <span>📞 {cliente.telefono}</span>}
            {cliente.correo   && <span>✉ {cliente.correo}</span>}
          </div>
          <div className="detail-header-badges">
            <span className="detail-header-badge">{cliente.alquileres.length} alquiler(es)</span>
            {montos.map(({ periodo, monto }) => (
              <span className="detail-header-badge" key={periodo}>
                {labelPeriodo(periodo)}: {formatMonto(monto)}
              </span>
            ))}
          </div>
        </div>
        <div className="detail-header-actions">
          <button
            className="btn btn-outline btn-sm"
            style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)', color: 'white' }}
            onClick={() => setShowEditarCliente(true)}
          >
            ✏ Editar datos
          </button>
        </div>
      </div>

      {/* Grid */}
      <div className="detail-grid">

        {/* Datos */}
        <div className="detail-card">
          <div className="detail-card-title">Datos del cliente</div>
          {[
            { icon: '👤', label: 'Nombre',   value: cliente.nombre },
            { icon: '🪪', label: 'Cédula',   value: cliente.cedula },
            { icon: '📞', label: 'Teléfono', value: cliente.telefono },
            { icon: '✉',  label: 'Correo',   value: cliente.correo, small: true },
            { icon: '📅', label: 'Registro', value: formatFecha(cliente.createdAt) },
          ].map(({ icon, label, value, small }) => (
            <div className="info-row" key={label}>
              <span className="info-icon">{icon}</span>
              <span className="info-label">{label}</span>
              <span className="info-value" style={small ? { fontSize: 12 } : {}}>
                {value ?? <span className="info-empty">No registrado</span>}
              </span>
            </div>
          ))}
        </div>

        {/* Alquileres */}
        <div>
          <div className="rentals-header">
            <div className="rentals-header-title">Alquileres</div>
            <button
              className="btn btn-primary btn-sm"
              disabled={cliente.alquileres.length >= 4}
              onClick={() => setShowAgregar(true)}
              title={cliente.alquileres.length >= 4 ? 'Máximo 4 alquileres' : ''}
            >
              + Agregar alquiler
            </button>
          </div>

          {cliente.alquileres.length === 0 ? (
            <div className="empty-state" style={{ padding: 40 }}>
              <div className="empty-icon">🚗</div>
              <div className="empty-title">Sin alquileres</div>
              <div className="empty-sub">Este cliente no tiene campos registrados</div>
            </div>
          ) : (
            <div className="rental-cards-list">
              {cliente.alquileres.map(alq => {
                const suspendido = alq.estado === 'suspendido';

                return (
                  <div key={alq.placa} className={`rental-card ${suspendido ? 'suspended' : ''}`}>
                    <div className="rental-card-header">
                      <div className="rental-card-header-left">
                        <span className="plate-badge">{alq.placa}</span>
                        <span className="badge badge-gray">{labelVehiculo(alq.tipoVehiculo)}</span>
                        {suspendido && <span className="badge badge-gray">⏸ Suspendido</span>}
                      </div>
                      <div className="rental-card-header-actions">
                        {/* Botón Editar — abre EditarAlquilerModal */}
                        <button
                          className="btn btn-ghost btn-xs"
                          onClick={() => setAlquilerAEditar(alq)}
                        >
                          ✏ Editar
                        </button>
                        <button
                          className={`btn btn-xs ${suspendido ? 'btn-success-soft' : 'btn-danger-soft'}`}
                          onClick={() => (suspendido ? setAlquilerAReactivar(alq) : setAlquilerASuspender(alq))}
                        >
                          {suspendido ? '▶ Reactivar' : '⏸ Suspender'}
                        </button>
                      </div>
                    </div>

                    <div className="rental-card-body">
                      <div>
                        <div className="rental-field-label">Contrato</div>
                        <div className="rental-field-value">{labelContrato(alq.tipoContrato)}</div>
                      </div>
                      <div>
                        <div className="rental-field-label">Periodo</div>
                        <div className="rental-field-value"><PeriodoBadge periodo={alq.periodo} /></div>
                      </div>
                      <div>
                        <div className="rental-field-label">Monto</div>
                        <div className="rental-field-value monto">{formatMonto(alq.monto)}</div>
                      </div>
                      <div>
                        <div className="rental-field-label">Próximo pago</div>
                        <div className="rental-field-value">{suspendido ? '—' : formatFecha(alq.proximoPago)}</div>
                      </div>
                      <div>
                        <div className="rental-field-label">Último pago</div>
                        <div className="rental-field-value">{textoUltimoPago(pagos, alq)}</div>
                      </div>
                      <div>
                        <div className="rental-field-label">Estado</div>
                        <div className="rental-field-value">
                          {suspendido
                            ? <span className="badge badge-gray">⏸ Suspendido</span>
                            : <StatusBadge proximoPago={alq.proximoPago} periodo={alq.periodo} />
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modales */}
      <EditarClienteModal
        open={showEditarCliente}
        cliente={cliente}
        onClose={() => setShowEditarCliente(false)}
        onGuardado={async nombre => {
          await onDatosActualizados();
          addToast(`Datos de ${nombre} actualizados.`, 'success');
          setShowEditarCliente(false);
        }}
      />

      <AgregarAlquilerModal
        open={showAgregar}
        cliente={cliente}
        onClose={() => setShowAgregar(false)}
        onGuardado={async () => {
          await onDatosActualizados();
          addToast('Alquiler agregado correctamente.', 'success');
          setShowAgregar(false);
        }}
      />

      {/* Modal editar/eliminar alquiler */}
      <EditarAlquilerModal
        open={!!alquilerAEditar}
        alquiler={alquilerAEditar}
        clienteNombre={cliente.nombre}
        onClose={() => setAlquilerAEditar(null)}
        onGuardado={async () => {
          await onDatosActualizados();
          addToast(`Alquiler ${alquilerAEditar?.placa} actualizado.`, 'success');
          setAlquilerAEditar(null);
        }}
        onEliminado={async () => {
          await onDatosActualizados();
          addToast(`Alquiler ${alquilerAEditar?.placa} eliminado.`, 'success');
          setAlquilerAEditar(null);
        }}
      />

      <ConfirmDialog
        open={!!alquilerASuspender}
        icon="⏸"
        title="¿Suspender alquiler?"
        msg={<>El alquiler de la placa <strong>{alquilerASuspender?.placa}</strong> quedará suspendido y no sumará al cobro.</>}
        acceptLabel="Sí, suspender"
        danger
        onAccept={doSuspender}
        onCancel={() => setAlquilerASuspender(null)}
      />

      {alquilerAReactivar && (
        <ReactivarAlquilerModal
          alquiler={alquilerAReactivar}
          onClose={() => setAlquilerAReactivar(null)}
          onReactivado={async () => {
            setAlquilerAReactivar(null);
            await onDatosActualizados();
            addToast(`Alquiler ${alquilerAReactivar.placa} reactivado.`, 'success');
          }}
        />
      )}
    </>
  );
}