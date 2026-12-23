/**
 * COMPONENTE: EditarClienteModal
 * ================================
 * Edita los datos personales de un cliente. Se monta solo mientras está abierto.
 */

import { useState } from "react";
import "../css/Components.css";
import "../css/EditarClienteModal.css";
import { ConfirmDialog } from "./Uicomponents";
import AvisoCedula from "./AvisoCedula";
import { actualizarCliente } from "../services/clienteService";
import { mensajeDeError } from "../services/errores";
import "../css/ConfirmarPagoModal.css";
import type { Cliente } from "../models/Types";

interface EditarClienteModalProps {
  cliente: Cliente;
  clientes: Cliente[]; // para avisar si la cédula ya existe
  onClose: () => void;
  onGuardado: (nombre: string) => void;
}

interface FormState {
  nombre: string;
  cedula: string;
  telefono: string;
  correo: string;
}

export default function EditarClienteModal({
  cliente, clientes, onClose, onGuardado,
}: EditarClienteModalProps) {
  const [form, setForm] = useState<FormState>({
    nombre:   cliente.nombre,
    cedula:   cliente.cedula   ?? "",
    telefono: cliente.telefono ?? "",
    correo:   cliente.correo   ?? "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [confirmGuardar, setConfirmGuardar] = useState(false);

  async function doGuardar() {
    setLoading(true);
    setError(null);
    setConfirmGuardar(false);
    try {
      // Un campo vacío se envía como "" para borrar el valor anterior
      await actualizarCliente(cliente.id, {
        nombre:   form.nombre.trim(),
        cedula:   form.cedula.trim(),
        telefono: form.telefono.trim(),
        correo:   form.correo.trim(),
      });
    } catch (err) {
      console.error("Error actualizando cliente:", err);
      setError(mensajeDeError(err, "No se pudieron guardar los cambios. Intentá de nuevo."));
      setLoading(false);
      return;
    }
    onGuardado(form.nombre.trim());
  }

  // Determina si un campo fue modificado para aplicar estilo visual
  function isModified(field: keyof FormState): boolean {
    return form[field] !== (cliente[field] ?? "");
  }

  const hayCambios = (Object.keys(form) as (keyof FormState)[]).some(isModified);
  const canSave = form.nombre.trim().length > 0 && hayCambios && !loading;

  return (
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div className="modal modal-md" onClick={(e) => e.stopPropagation()}>

        <div className="modal-header">
          <div>
            <div className="modal-title">Editar cliente</div>
            <div className="modal-sub">{cliente.nombre}</div>
          </div>
          <button className="close-btn" onClick={onClose} disabled={loading}>✕</button>
        </div>

        <div className="modal-body">
          <div className="form-grid form-grid-2">

            {/* Nombre */}
            <div className="form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="form-label">Nombre completo <span>*</span></label>
              <input
                className={`form-input ${isModified("nombre") ? "modified" : ""}`}
                placeholder="Nombre completo"
                value={form.nombre}
                disabled={loading}
                onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              />
            </div>

            {/* Cédula */}
            <div className="form-group">
              <label className="form-label">Cédula</label>
              <input
                className={`form-input ${isModified("cedula") ? "modified" : ""}`}
                placeholder="Ej: 1-0852-0341"
                value={form.cedula}
                disabled={loading}
                onChange={(e) => setForm((f) => ({ ...f, cedula: e.target.value }))}
              />
              <AvisoCedula clientes={clientes} cedula={form.cedula} exceptoId={cliente.id} />
            </div>

            {/* Teléfono */}
            <div className="form-group">
              <label className="form-label">Teléfono</label>
              <input
                className={`form-input ${isModified("telefono") ? "modified" : ""}`}
                placeholder="Ej: 8845-2211"
                value={form.telefono}
                disabled={loading}
                onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))}
              />
            </div>

            {/* Correo */}
            <div className="form-group" style={{ gridColumn: "1 / -1" }}>
              <label className="form-label">Correo electrónico</label>
              <input
                className={`form-input ${isModified("correo") ? "modified" : ""}`}
                placeholder="Ej: cliente@correo.com"
                type="email"
                value={form.correo}
                disabled={loading}
                onChange={(e) => setForm((f) => ({ ...f, correo: e.target.value }))}
              />
            </div>
          </div>

          {/* Preview de cambios pendientes */}
          {hayCambios && (
            <div className="changes-preview">
              <div className="changes-preview-title">Cambios pendientes</div>
              {isModified("nombre")   && <div>• Nombre: <strong>{form.nombre}</strong></div>}
              {isModified("cedula")   && <div>• Cédula: <strong>{form.cedula   || "—"}</strong></div>}
              {isModified("telefono") && <div>• Teléfono: <strong>{form.telefono || "—"}</strong></div>}
              {isModified("correo")   && <div>• Correo: <strong>{form.correo   || "—"}</strong></div>}
            </div>
          )}
          {error && <div className="pago-error" role="alert">⚠ {error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            className="btn btn-primary"
            disabled={!canSave}
            onClick={() => setConfirmGuardar(true)}
          >
            {loading ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmGuardar}
        icon="✏️"
        title="¿Guardar cambios?"
        msg={<>Se actualizarán los datos de <strong>{cliente.nombre}</strong>.</>}
        acceptLabel="Guardar"
        cancelLabel="Revisar"
        onAccept={doGuardar}
        onCancel={() => setConfirmGuardar(false)}
      />
    </div>
  );
}