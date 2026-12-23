import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { EN_WORKERS } from "./plataforma";
import { ESTILO, escribirXlsx, serieExcel, type Celda, type Hoja } from "./xlsx-escritor";
import { partesLocales } from "./zona";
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
const celdaXlsx = (v: unknown, t: TipoColumna = "texto"): Celda => {
  if (v === null || v === undefined || v === "") return { v: null };
  if (t === "monto" || t === "numero") return { v: Number(v), s: ESTILO[t] };
  if (t === "fecha") return { v: serieExcel(new Date(v as Date).setUTCHours(0, 0, 0, 0)), s: ESTILO.fecha };
  // Excel no maneja zonas horarias: se escribe la hora local de la institución, igual que en pantalla y en el PDF.
  if (t === "fechaHora") { const p = partesLocales(new Date(v as Date)); return { v: serieExcel(Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo)), s: ESTILO.fechaHora }; }
  return { v: String(v) };
};
const totalesDe = (r: { columnas: Columna[]; filas: Record<string, unknown>[] }, claves?: string[]) =>
  claves?.length ? Object.fromEntries(claves.map((k) => [k, r.filas.reduce((s, f) => s + (Number(f[k]) || 0), 0)])) : null;

const ANCHO: Partial<Record<TipoColumna, number>> = { monto: 16, fecha: 12, fechaHora: 17, numero: 12 };
function hoja(titulo: string, subtitulo: string | undefined, cab: Cabecera, columnas: Columna[], filas: Record<string, unknown>[], totales?: string[]): Hoja {
  const tot = totalesDe({ columnas, filas }, totales);
  return {
    nombre: titulo, inmovilizar: 5, anchos: columnas.map((c) => c.ancho ?? ANCHO[c.tipo ?? "texto"] ?? 28),
    filtro: filas.length ? { fila: 5, ultima: 5 + filas.length } : undefined,
    *filas() {
      yield [{ v: cab.institucion, s: ESTILO.institucion }];
      yield [{ v: titulo, s: ESTILO.titulo }];
      yield [{ v: subtitulo ?? "" }];
      yield [{ v: `Generado el ${fmtFechaHora(new Date())} por ${cab.usuario} · ${filas.length} registro(s)`, s: ESTILO.nota }];
      yield columnas.map((c) => ({ v: c.titulo, s: ESTILO.encabezado }));
      for (const f of filas) yield columnas.map((c) => celdaXlsx(f[c.clave], c.tipo));
      if (tot) yield columnas.map((c, i) => (c.clave in tot ? { v: tot[c.clave], s: c.tipo === "monto" ? ESTILO.totalMonto : ESTILO.totalNumero } : { v: i === 0 ? "TOTAL" : null, s: ESTILO.total }));
    },
  };
}

export function aXlsx(r: Reporte, cab: Cabecera): Buffer {
  return escribirXlsx([
    hoja(r.titulo, r.subtitulo, cab, r.columnas, r.filas, r.totales),
    ...(r.anexos ?? []).map((a) => hoja(a.titulo, r.titulo, cab, a.columnas, a.filas)),
  ], "OPERIX Inventario");
}

// En Workers hay 128 MB de memoria y el PDF se arma completo en ella. El Excel no tiene este tope.
export const LIMITE_PDF = Number(process.env.PDF_MAX_FILAS) || (EN_WORKERS ? 1500 : 5000);

export function aPdf(r: Reporte, cab: Cabecera): Buffer {
  const doc = new jsPDF({ orientation: r.horizontal || r.columnas.length > 7 ? "landscape" : "portrait", unit: "mm", format: "letter", compress: true });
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
  const pdf = Buffer.from(doc.output("arraybuffer"));
  // jsPDF deja referenciado el último documento: sin esto quedan retenidos unos 50 MB hasta el siguiente informe.
  (doc as unknown as { lastAutoTable: unknown }).lastAutoTable = null;
  (doc.internal.pages as unknown[]).length = 0;
  return pdf;
}
