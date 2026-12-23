/**
 * COMPONENTE: GraficoBarras
 * =========================
 * Un monto por mes. El detalle aparece al pasar el mouse o con el teclado, y
 * los mismos valores están en la tabla del reporte.
 */

import { useState } from 'react';
import { formatMonto } from '../utils/Formatters';

interface GraficoBarrasProps {
  titulo: string;
  puntos: { etiqueta: string; valor: number }[];
}

/** Tope redondo del eje: 1, 2, 2,5 o 5 por una potencia de 10. */
function tope(max: number): number {
  if (max <= 0) return 1;
  const base = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((n) => n * base).find((n) => n >= max)!;
}

export default function GraficoBarras({ titulo, puntos }: GraficoBarrasProps) {
  const [activo, setActivo] = useState<number | null>(null);
  const max = Math.max(0, ...puntos.map((p) => p.valor));
  const eje = tope(max);

  return (
    <div className="table-card reporte-tabla grafico">
      <div className="table-title">{titulo}</div>
      <div className="grafico-area">
        {[1, 0.5, 0].map((f) => (
          <div key={f} className="grafico-linea" style={{ bottom: `${f * 100}%` }}>
            <span>{formatMonto(eje * f)}</span>
          </div>
        ))}
        <div className="grafico-barras">
          {puntos.map((p, i) => (
            <div
              key={p.etiqueta}
              className="grafico-columna"
              tabIndex={0}
              role="img"
              aria-label={`${p.etiqueta}: ${formatMonto(p.valor)}`}
              onMouseEnter={() => setActivo(i)}
              onMouseLeave={() => setActivo(null)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
            >
              <div className="grafico-barra" style={{ height: `${(p.valor / eje) * 100}%` }} />
              {activo === i && (
                <div className="grafico-detalle" style={{ bottom: `calc(${(p.valor / eje) * 100}% + 6px)` }}>
                  <strong>{formatMonto(p.valor)}</strong>
                  {p.etiqueta}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="grafico-meses" aria-hidden="true">
        {puntos.map((p) => <span key={p.etiqueta}>{p.etiqueta.slice(0, 3)}</span>)}
      </div>
    </div>
  );
}
