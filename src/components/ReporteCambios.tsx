/**
 * COMPONENTE: ReporteCambios
 * ==========================
 * Carga el historial de cambios solo cuando se abre su pestaña. Sin él no se
 * muestra el reporte: parecería que no hubo cambios.
 */

import { useEffect, useState } from 'react';
import { obtenerCambios } from '../services/cambioService';
import { mensajeDeError } from '../services/errores';
import { anulacionesYCambios } from '../utils/ReportesGestion';
import type { Cambio, Cliente, Pago } from '../models/Types';
import ReporteVista from './ReporteVista';

interface ReporteCambiosProps {
  clientes: Cliente[];
  pagos: Pago[];
  desde: string;
  hasta: string;
}

export default function ReporteCambios({ clientes, pagos, desde, hasta }: ReporteCambiosProps) {
  const [cambios, setCambios] = useState<Cambio[] | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    obtenerCambios()
      .then((c) => { if (vigente) setCambios(c); })
      .catch((err) => {
        console.error('Error cargando cambios:', err);
        if (vigente) setError(mensajeDeError(err, 'No se pudo cargar el historial de cambios.'));
      });
    return () => { vigente = false; };
  }, [intento]);

  if (error) {
    return (
      <div className="reporte-error" role="alert">
        ⚠ {error}{' '}
        <button className="btn btn-outline btn-sm" onClick={() => { setError(null); setIntento((n) => n + 1); }}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!cambios) return <p className="reporte-nota">Cargando historial…</p>;
  return <ReporteVista reporte={anulacionesYCambios(clientes, pagos, cambios, desde, hasta)} />;
}
