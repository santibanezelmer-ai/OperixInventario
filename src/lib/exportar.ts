import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { fmtCLP, fmtFecha, fmtFechaHora, fmtNum } from "./format";

export type TipoColumna = "texto" | "monto" | "numero" | "fecha" | "fechaHora";
export interface Columna { clave: string; titulo: string; tipo?: TipoColumna; ancho?: number }
export interface Reporte {
  titulo: string;
  subtitulo?: string;
  columnas: Columna[];
  filas: Record<string, unknown>[];
  /** Claves de columnas que se totalizan al final. */
  totales?: string[];
  horizontal?: boolean;
  /** Secciones adicionales (p. ej. "No registrados" en inventario). */
  anexos?: { titulo: string; columnas: Columna[]; filas: Record<string, unknown>[] }[];
}
export interface Cabecera { institucion: string; rut: string; usuario: string }

const valorPdf = (v: unknown, t: TipoColumna = "texto") => {
  if (v === null || v === undefined || v === "") return "";
  if (t === "monto") return fmtCLP(v as number);
  if (t === "numero") return fmtNum(v as number);
  if (t === "fecha") return fmtFecha(v as Date);
  if (t === "fechaHora") return fmtFechaHora(v as Date);
  return String(v);
};
const valorXlsx = (v: unknown, t: TipoColumna = "texto") => {
  if (v === null || v === undefined || v === "") return null;
  if (t === "monto" || t === "numero") return Number(v);
  if (t === "fecha") { const d = v as Date; return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  if (t === "fechaHora") return v as Date;
  return String(v);
};
const totalesDe = (r: { columnas: Columna[]; filas: Record<string, unknown>[] }, claves?: string[]) =>
  claves?.length ? Object.fromEntries(claves.map((k) => [k, r.filas.reduce((s, f) => s + (Number(f[k]) || 0), 0)])) : null;

function hoja(wb: ExcelJS.Workbook, nombre: string, titulo: string, subtitulo: string | undefined, cab: Cabecera, columnas: Columna[], filas: Record<string, unknown>[], totales?: string[]) {
  const ws = wb.addWorksheet(nombre.slice(0, 31).replace(/[\\/?*[\]:]/g, " "), { views: [{ state: "frozen", ySplit: 5 }] });
  ws.addRow([cab.institucion]).font = { bold: true, size: 12 };
  ws.addRow([titulo]).font = { bold: true, size: 14 };
  ws.addRow([subtitulo ?? ""]);
  ws.addRow([`Generado el ${fmtFechaHora(new Date())} por ${cab.usuario} · ${filas.length} registro(s)`]).font = { italic: true, size: 9, color: { argb: "FF64748B" } };
  const h = ws.addRow(columnas.map((c) => c.titulo));
  h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } }; c.alignment = { vertical: "middle", wrapText: true }; });
  for (const f of filas) ws.addRow(columnas.map((c) => valorXlsx(f[c.clave], c.tipo)));
  const tot = totalesDe({ columnas, filas }, totales);
  if (tot) {
    const r = ws.addRow(columnas.map((c, i) => (c.clave in tot ? tot[c.clave] : i === 0 ? "TOTAL" : null)));
    r.font = { bold: true };
  }
  columnas.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.ancho ?? (c.tipo === "monto" ? 16 : c.tipo === "fecha" ? 12 : c.tipo === "fechaHora" ? 17 : c.tipo === "numero" ? 12 : 28);
    if (c.tipo === "monto") col.numFmt = '"$"#,##0;[Red]-"$"#,##0';
    if (c.tipo === "numero") col.numFmt = "#,##0.###";
    if (c.tipo === "fecha") col.numFmt = "dd-mm-yyyy";
    if (c.tipo === "fechaHora") col.numFmt = "dd-mm-yyyy hh:mm";
  });
  if (filas.length) ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + filas.length, column: columnas.length } };
}

export async function aXlsx(r: Reporte, cab: Cabecera): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "OPERIX Inventario";
  wb.created = new Date();
  hoja(wb, r.titulo, r.titulo, r.subtitulo, cab, r.columnas, r.filas, r.totales);
  for (const a of r.anexos ?? []) hoja(wb, a.titulo, a.titulo, r.titulo, cab, a.columnas, a.filas);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const LIMITE_PDF = 5000;

export function aPdf(r: Reporte, cab: Cabecera): Buffer {
  const doc = new jsPDF({ orientation: r.horizontal || r.columnas.length > 7 ? "landscape" : "portrait", unit: "mm", format: "letter" });
  const ancho = doc.internal.pageSize.getWidth();
  const encabezado = (titulo: string) => {
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(30, 64, 175).text(cab.institucion, 12, 10);
    if (cab.rut) doc.setFont("helvetica", "normal").setTextColor(100).text(`RUT ${cab.rut}`, 12, 14);
    doc.setFontSize(8).setTextColor(100).text(`Generado: ${fmtFechaHora(new Date())} · ${cab.usuario}`, ancho - 12, 10, { align: "right" });
    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(15, 23, 42).text(titulo, 12, 22);
  };
  const tabla = (titulo: string, sub: string | undefined, columnas: Columna[], filas: Record<string, unknown>[], totales?: string[], nueva = false) => {
    if (nueva) doc.addPage();
    encabezado(titulo);
    let y = 27;
    const truncado = filas.length > LIMITE_PDF;
    const subt = [sub, truncado ? `Se muestran los primeros ${LIMITE_PDF} de ${filas.length} registros; use la exportación a Excel para el detalle completo.` : `${filas.length} registro(s)`].filter(Boolean).join(" · ");
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(71, 85, 105);
    const lineas = doc.splitTextToSize(subt, ancho - 24) as string[];
    doc.text(lineas, 12, y); y += lineas.length * 3.8 + 1;
    const datos = filas.slice(0, LIMITE_PDF);
    const tot = totalesDe({ columnas, filas }, totales);
    autoTable(doc, {
      startY: y,
      head: [columnas.map((c) => c.titulo)],
      body: datos.map((f) => columnas.map((c) => valorPdf(f[c.clave], c.tipo))),
      foot: tot ? [columnas.map((c, i) => (c.clave in tot ? valorPdf(tot[c.clave], c.tipo) : i === 0 ? "TOTAL" : ""))] : undefined,
      showFoot: "lastPage",
      styles: { fontSize: 7, cellPadding: 1.2, overflow: "linebreak" },
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [226, 232, 240], textColor: 15, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries(columnas.map((c, i) => [i, { halign: c.tipo === "monto" || c.tipo === "numero" ? "right" : "left" }])),
      margin: { left: 12, right: 12, top: 28 },
      didDrawPage: (d) => { if (d.pageNumber > 1) encabezado(titulo); },
    });
  };
  tabla(r.titulo, r.subtitulo, r.columnas, r.filas, r.totales);
  for (const a of r.anexos ?? []) tabla(a.titulo, r.titulo, a.columnas, a.filas, undefined, true);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5).setTextColor(120).text(`Página ${i} de ${n} · OPERIX Inventario`, ancho / 2, doc.internal.pageSize.getHeight() - 6, { align: "center" }); }
  return Buffer.from(doc.output("arraybuffer"));
}
