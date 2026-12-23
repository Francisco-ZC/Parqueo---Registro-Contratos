/**
 * PÁGINA: ClienteDetailPage
 * =========================
 * Datos, alquileres e historial de pagos de un cliente.
 */

import { useState } from 'react';
import '../css/Components.css';
import '../css/ClienteDetailsPage.css';
import { ConfirmDialog, StatusBadge, PeriodoBadge } from '../components/Uicomponents';
import EditarClienteModal   from '../components/EditarClienteModal';
import AgregarAlquilerModal from '../components/AgregarAlquilerModal';
import TablaPagos           from '../components/TablaPagos';
import EditarAlquilerModal  from '../components/EditarAlquilerModal';
import ReactivarAlquilerModal from '../components/ReactivarAlquilerModal';
import {
  formatMonto, formatFecha, getInitials, labelPeriodo, labelVehiculo, labelContrato,
} from '../utils/Formatters';
import { alquileresActivos, montosPorPeriodo, ultimoPago } from '../utils/Calculos';
import { suspenderAlquiler } from '../services/alquilerService';
import { archivarCliente, eliminarCliente, restaurarCliente } from '../services/clienteService';
import { mensajeDeError } from '../services/errores';
import type { Cliente, Alquiler, Pago, ToastType } from '../models/Types';

interface ClienteDetailPageProps {
  cliente: Cliente;
  clientes: Cliente[];
  pagos: Pago[] | null; // null si no se pudieron cargar
  usuario: string; // email, queda en el historial de cambios
  onBack: () => void;
  onAnularPago: (pago: Pago) => void;
  onDatosActualizados: () => Promise<void>;
  addToast: (msg: string, type?: ToastType) => void;
}

const MAX_HISTORIAL = 10;

type AccionCliente = 'archivar' | 'restaurar' | 'eliminar';

function textoUltimoPago(pagos: Pago[] | null, alquiler: Alquiler): string {
  if (!pagos) return 'No disponible';
  const fecha = ultimoPago(pagos, alquiler);
  return fecha ? formatFecha(fecha) : 'Sin pagos';
}

export default function ClienteDetailPage({
  cliente, clientes, pagos, usuario, onBack, onAnularPago, onDatosActualizados, addToast,
}: ClienteDetailPageProps) {
  const [alquilerASuspender, setAlquilerASuspender] = useState<Alquiler | null>(null);
  const [alquilerAReactivar, setAlquilerAReactivar] = useState<Alquiler | null>(null);
  const [alquilerAEditar, setAlquilerAEditar]     = useState<Alquiler | null>(null); // editar/eliminar
  const [showEditarCliente, setShowEditarCliente] = useState(false);
  const [showAgregar, setShowAgregar]             = useState(false);
  const [accionCliente, setAccionCliente]         = useState<AccionCliente | null>(null);
  const [verTodos, setVerTodos]                   = useState(false);

  const initials   = getInitials(cliente.nombre);
  const montos     = montosPorPeriodo(alquileresActivos(cliente));
  const historial  = (pagos ?? []).filter((p) => p.clienteId === cliente.id);
  // Sin saber si tiene pagos no se ofrece eliminar
  const vacio      = !!pagos && historial.length === 0 && cliente.alquileres.length === 0;

  async function doAccionCliente(accion: AccionCliente) {
    setAccionCliente(null);
    const { hacer, listo } = {
      archivar:  { hacer: archivarCliente,  listo: 'archivado' },
      restaurar: { hacer: restaurarCliente, listo: 'restaurado' },
      eliminar:  { hacer: eliminarCliente,  listo: 'eliminado' },
    }[accion];
    try {
      await hacer(cliente.id, usuario);
    } catch (err) {
      console.error(`Error al ${accion} cliente:`, err);
      addToast(mensajeDeError(err, `No se pudo ${accion} el cliente.`), 'error');
      return;
    }
    addToast(`Cliente ${cliente.nombre} ${listo}.`, 'success');
    if (accion !== 'restaurar') onBack();
    await onDatosActualizados();
  }

  async function doSuspender() {
    if (!alquilerASuspender) return;
    const { placa } = alquilerASuspender;
    setAlquilerASuspender(null);
    try {
      await suspenderAlquiler(placa, usuario);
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
            {cliente.archivado && <span className="detail-header-badge">🗄 Archivado</span>}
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
          {vacio ? (
            <button className="btn btn-danger-soft btn-sm" onClick={() => setAccionCliente('eliminar')}>
              🗑 Eliminar
            </button>
          ) : cliente.archivado ? (
            <button className="btn btn-success-soft btn-sm" onClick={() => doAccionCliente('restaurar')}>
              ↩ Restaurar
            </button>
          ) : (
            <button
              className="btn btn-ghost btn-sm"
              disabled={alquileresActivos(cliente).length > 0}
              title={alquileresActivos(cliente).length > 0 ? 'Primero suspendé o eliminá sus alquileres activos' : ''}
              onClick={() => setAccionCliente('archivar')}
            >
              🗄 Archivar
            </button>
          )}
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
              disabled={cliente.archivado || cliente.alquileres.length >= 4}
              onClick={() => setShowAgregar(true)}
              title={cliente.archivado ? 'Primero restaurá al cliente' : cliente.alquileres.length >= 4 ? 'Máximo 4 alquileres' : ''}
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
                          disabled={cliente.archivado}
                          title={cliente.archivado ? 'Primero restaurá al cliente' : ''}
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

      {/* Historial de pagos */}
      <div className="table-card historial-card">
        <div className="table-header">
          <div className="table-title">Historial de pagos</div>
          {historial.length > MAX_HISTORIAL && (
            <button className="btn btn-ghost btn-sm" onClick={() => setVerTodos(!verTodos)}>
              {verTodos ? 'Ver menos' : `Ver los ${historial.length}`}
            </button>
          )}
        </div>
        {historial.length === 0 ? (
          <div className="empty-state" style={{ padding: 40 }}>
            <div className="empty-title">{pagos ? 'Sin pagos registrados' : 'No se pudieron cargar los pagos'}</div>
          </div>
        ) : (
          <TablaPagos
            pagos={verTodos ? historial : historial.slice(0, MAX_HISTORIAL)}
            onAnular={onAnularPago}
          />
        )}
      </div>

      {/* Modales */}
      {showEditarCliente && (
        <EditarClienteModal
          cliente={cliente}
          clientes={clientes}
          onClose={() => setShowEditarCliente(false)}
          onGuardado={async nombre => {
            setShowEditarCliente(false);
            addToast(`Datos de ${nombre} actualizados.`, 'success');
            await onDatosActualizados();
          }}
        />
      )}

      <ConfirmDialog
        open={accionCliente === 'archivar'}
        icon="🗄"
        title="¿Archivar cliente?"
        msg={<><strong>{cliente.nombre}</strong> saldrá de la lista principal. Sus pagos se conservan y se puede restaurar después.</>}
        acceptLabel="Sí, archivar"
        onAccept={() => doAccionCliente('archivar')}
        onCancel={() => setAccionCliente(null)}
      />
      <ConfirmDialog
        open={accionCliente === 'eliminar'}
        icon="🗑"
        title="¿Eliminar cliente?"
        msg={<>Se eliminará a <strong>{cliente.nombre}</strong>. No se puede deshacer.</>}
        acceptLabel="Sí, eliminar"
        danger
        onAccept={() => doAccionCliente('eliminar')}
        onCancel={() => setAccionCliente(null)}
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
      {alquilerAEditar && (
        <EditarAlquilerModal
          alquiler={alquilerAEditar}
          clienteNombre={cliente.nombre}
          usuario={usuario}
          onClose={() => setAlquilerAEditar(null)}
          onFallo={() => void onDatosActualizados()}
          onGuardado={async placa => {
            setAlquilerAEditar(null);
            addToast(`Alquiler ${placa} actualizado.`, 'success');
            await onDatosActualizados();
          }}
          onEliminado={async () => {
            setAlquilerAEditar(null);
            addToast(`Alquiler ${alquilerAEditar.placa} eliminado.`, 'success');
            await onDatosActualizados();
          }}
        />
      )}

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
          usuario={usuario}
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