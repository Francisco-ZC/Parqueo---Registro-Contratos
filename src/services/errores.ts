/**
 * ERRORES CON MENSAJE PARA EL USUARIO
 * ===================================
 * Los servicios lanzan ErrorNegocio cuando rechazan una operación por una
 * regla del parqueo. La UI muestra su mensaje tal cual.
 */
export class ErrorNegocio extends Error {}

/** Convierte cualquier error en un texto que se le puede mostrar al usuario. */
export function mensajeDeError(err: unknown, porDefecto: string): string {
  if (err instanceof ErrorNegocio) return err.message;
  const code = (err as { code?: string } | null)?.code;
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'No hay conexión a internet. Revisala e intentá de nuevo.';
  }
  if (code === 'permission-denied') {
    return 'Tu cuenta no tiene permiso para hacer esto.';
  }
  return porDefecto;
}
