import { clienteConCedula } from '../utils/Clientes';
import type { Cliente } from '../models/Types';

interface AvisoCedulaProps {
  clientes: Cliente[];
  cedula: string;
  exceptoId?: string;
}

/** Avisa si la cédula ya es de otro cliente. No impide guardar. */
export default function AvisoCedula({ clientes, cedula, exceptoId }: AvisoCedulaProps) {
  const otro = clienteConCedula(clientes, cedula, exceptoId);
  if (!otro) return null;
  return (
    <span className="form-hint warn">
      ⚠ Esta cédula ya está registrada a nombre de {otro.nombre}{otro.archivado && ' (archivado)'}.
    </span>
  );
}
