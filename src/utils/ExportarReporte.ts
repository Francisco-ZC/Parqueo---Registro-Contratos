/**
 * EXPORTAR REPORTES
 * =================
 * Convierten a PDF o Excel el mismo Reporte que se ve en pantalla. Los archivos
 * se generan en el navegador: ningún dato sale a otro servicio. Las librerías
 * se cargan solo al exportar, para no hacer más lento el inicio.
 */

import type { Celda, Reporte, TipoDato } from './Reportes';
import { formatFecha, formatMonto } from './Formatters';
import logoPdf from '../assets/logo-pdf.jpg';

const NEGOCIO = 'Parqueo Público Puriscal';

/** Texto de una celda, igual en pantalla y en PDF. */
export function formatCelda(valor: Celda, tipo: TipoDato): string {
  if (valor === null || valor === '') return '—';
  if (tipo === 'monto')      return formatMonto(Number(valor));
  if (tipo === 'fecha')      return formatFecha(String(valor));
  if (tipo === 'porcentaje') return `${Math.round(Number(valor) * 100)} %`;
  return String(valor);
}

/**
 * Las fuentes básicas del PDF no tienen ₡ ni los espacios especiales. En las
 * columnas de montos el símbolo se dibuja; dentro de un texto se escribe CRC.
 */
function textoPdf(s: string): string {
  return s.replace(/₡\s*/g, 'CRC ').replace(/[\u00a0\u2009\u202f]/g, ' ');
}

const generado = () =>
  `Generado el ${new Date().toLocaleString('es-CR', { dateStyle: 'medium', timeStyle: 'short' })}`;

const esNumero = (tipo: TipoDato) => tipo !== 'texto' && tipo !== 'fecha';

// ─── PDF ─────────────────────────────────────────────────────

/** Sin el logo el PDF sigue sirviendo: un fallo al leerlo no impide exportar. */
async function cargarLogo(): Promise<Uint8Array | null> {
  try {
    const r = await fetch(logoPdf);
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export async function crearPdf(reporte: Reporte): Promise<Blob> {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), cargarLogo(),
  ]);
  const ancho = Math.max(...reporte.tablas.map((t) => t.columnas.length));
  const doc   = new jsPDF({ orientation: ancho > 6 ? 'landscape' : 'portrait', format: 'letter' });
  const M = 14;
  const anchoUtil = doc.internal.pageSize.getWidth() - M * 2;
  const alto      = doc.internal.pageSize.getHeight();
  let y = 16;

  const escribir = (s: string, tamano: number, negrita = false, anchoTexto = anchoUtil) => {
    doc.setFont('helvetica', negrita ? 'bold' : 'normal').setFontSize(tamano);
    for (const linea of doc.splitTextToSize(textoPdf(s), anchoTexto) as string[]) {
      if (y > alto - 18) { doc.addPage(); y = 16; }
      doc.text(linea, M, y);
      y += tamano * 0.5;
    }
  };
  /** Dos rayas inclinadas sobre la C, a la altura de las mayúsculas. */
  const dibujarColon = (x: number, base: number) => {
    const mm = doc.getFontSize() / doc.internal.scaleFactor;
    doc.setLineWidth(mm * 0.07).setDrawColor(doc.getTextColor());
    for (const dx of [0.24, 0.42]) doc.line(x + mm * dx, base + mm * 0.08, x + mm * (dx + 0.2), base - mm * 0.8);
  };
  const esColon = (s: string) => /^₡[\d\s\u00a0\u202f]+$/.test(s);
  const tabla = (head: string[], body: string[][], tipos: TipoDato[]) => {
    autoTable(doc, {
      startY: y,
      head: [head.map(textoPdf)],
      // Espacio duro: un monto no se parte en dos líneas
      body: body.map((f) => f.map((s) => (esColon(s) ? 'C' + s.slice(1).replace(/\s/g, '\u00a0') : textoPdf(s)))),
      margin: { left: M, right: M, bottom: 16 },
      styles: { fontSize: 8, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: [6, 113, 183] },
      columnStyles: Object.fromEntries(tipos.map((t, i) => [i, { halign: esNumero(t) ? 'right' : 'left' }])),
      didParseCell: ({ section, column, cell }) => {
        if (section === 'head' && esNumero(tipos[column.index])) cell.styles.halign = 'right';
      },
      didDrawCell: ({ section, row, column, cell }) => {
        if (section !== 'body' || !esColon(body[row.index][column.index])) return;
        const { x, y: arriba } = cell.getTextPos();
        dibujarColon(x - doc.getTextWidth(cell.text[0]), arriba + (doc.getFontSize() / doc.internal.scaleFactor) * 0.85);
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  };

  const LOGO = 26;
  if (logo) doc.addImage(logo, 'JPEG', M + anchoUtil - LOGO, 9, LOGO, LOGO);
  const anchoTitulo = anchoUtil - (logo ? LOGO + 4 : 0);
  escribir(NEGOCIO, 10, false, anchoTitulo);
  y += 2;
  escribir(reporte.titulo, 15, true, anchoTitulo);
  escribir([...reporte.filtros, generado()].join('  ·  '), 9, false, anchoTitulo);
  y = Math.max(y + 2, logo ? 9 + LOGO + 3 : 0);
  tabla(
    ['Resumen', 'Valor', 'Detalle'],
    reporte.resumen.map((r) => [r.titulo, formatCelda(r.valor, r.tipo), r.detalle ?? '']),
    ['texto', 'monto', 'texto']
  );
  for (const t of reporte.tablas) {
    escribir(t.titulo, 11, true);
    if (t.filas.length === 0) { escribir(t.vacia, 9); y += 5; continue; }
    tabla(
      t.columnas.map((c) => c.titulo),
      t.filas.map((f) => f.map((v, i) => formatCelda(v, t.columnas[i].tipo))),
      t.columnas.map((c) => c.tipo)
    );
  }
  for (const nota of reporte.notas) escribir(nota, 8);

  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p).setFont('helvetica', 'normal').setFontSize(8);
    doc.text(`Página ${p} de ${paginas}`, doc.internal.pageSize.getWidth() - M, alto - 8, { align: 'right' });
  }
  return doc.output('blob');
}

// ─── EXCEL ───────────────────────────────────────────────────

const FORMATO: Partial<Record<TipoDato, string>> = {
  monto: '"₡"#,##0', numero: '0', porcentaje: '0%', fecha: 'dd/mm/yyyy',
};

/** Montos y fechas van como números y fechas reales, para poder sumar y filtrar. */
function celdaExcel(valor: Celda, tipo: TipoDato) {
  if (valor === null || valor === '') return null;
  const format = FORMATO[tipo];
  if (tipo === 'fecha') return { value: new Date(`${valor}T00:00:00Z`), type: Date, format };
  if (tipo === 'texto') return { value: String(valor), type: String };
  return { value: Number(valor), type: Number, format };
}

/** Una hoja con el resumen y otra por cada tabla. */
export function hojasExcel(reporte: Reporte) {
  const negrita = (value: string) => ({ value, type: String, fontWeight: 'bold' as const });
  return [
    {
      sheet: 'Resumen',
      columns: [{ width: 34 }, { width: 18 }, { width: 40 }],
      data: [
        [negrita(NEGOCIO)],
        [negrita(reporte.titulo)],
        ...[...reporte.filtros, generado()].map((f) => [{ value: f, type: String }]),
        [],
        ['Resumen', 'Valor', 'Detalle'].map(negrita),
        ...reporte.resumen.map((r) => [
          { value: r.titulo, type: String }, celdaExcel(r.valor, r.tipo), celdaExcel(r.detalle ?? null, 'texto'),
        ]),
        [],
        ...reporte.notas.map((n) => [{ value: n, type: String }]),
      ],
    },
    ...reporte.tablas.map((t) => ({
      sheet: t.titulo.slice(0, 31),
      stickyRowsCount: 1,
      columns: t.columnas.map((c, i) => ({
        width: Math.min(40, 3 + Math.max(c.titulo.length, ...t.filas.map((f) => formatCelda(f[i], c.tipo).length))),
      })),
      data: [
        t.columnas.map((c) => negrita(c.titulo)),
        ...(t.filas.length > 0
          ? t.filas.map((f) => f.map((v, i) => celdaExcel(v, t.columnas[i].tipo)))
          : [[{ value: t.vacia, type: String }]]),
      ],
    })),
  ];
}

export async function crearExcel(reporte: Reporte): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  type Hojas = Parameters<typeof writeXlsxFile>[0];
  return writeXlsxFile(hojasExcel(reporte) as unknown as Hojas & object[]).toBlob();
}

// ─── DESCARGA ────────────────────────────────────────────────

export async function descargarReporte(reporte: Reporte, formato: 'pdf' | 'xlsx'): Promise<void> {
  const blob = await (formato === 'pdf' ? crearPdf(reporte) : crearExcel(reporte));
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = `${reporte.archivo}.${formato}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
