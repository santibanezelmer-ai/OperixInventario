/** Escritor liviano de .xlsx: comprime las filas a medida que se generan, sin armar el libro completo en memoria (ver xlsx-lector.ts). */
import { Deflate, strToU8 } from "fflate";

/** Índices de `cellXfs` en ESTILOS. */
export const ESTILO = { normal: 0, institucion: 1, titulo: 2, nota: 3, encabezado: 4, monto: 5, numero: 6, fecha: 7, fechaHora: 8, total: 9, totalMonto: 10, totalNumero: 11 } as const;
export type Celda = { v: string | number | null; s?: number };
/** Milisegundos UTC → número de serie de Excel. */
export const serieExcel = (utc: number) => utc / 86_400_000 + 25_569;
export interface Hoja { nombre: string; anchos: number[]; filas: () => Iterable<Celda[]>; inmovilizar?: number; filtro?: { fila: number; ultima: number } }

const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PAQ = "http://schemas.openxmlformats.org/package/2006";
// Excel rechaza el archivo si contiene caracteres de control o sustitutos sueltos.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const letra = (n: number): string => (n > 26 ? letra(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

const fuente = (tam: number, extra = "", color = '<color theme="1"/>') => `<font>${extra}<sz val="${tam}"/>${color}<name val="Calibri"/><family val="2"/></font>`;
const xf = (fmt: number, f: number, fondo = 0, extra = "") => `<xf numFmtId="${fmt}" fontId="${f}" fillId="${fondo}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${extra ? ` applyAlignment="1">${extra}</xf>` : "/>"}`;
const ESTILOS = `${X}<styleSheet xmlns="${NS}"><numFmts count="4"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;[Red]\\-&quot;$&quot;#,##0"/><numFmt numFmtId="165" formatCode="#,##0.###"/><numFmt numFmtId="166" formatCode="dd\\-mm\\-yyyy"/><numFmt numFmtId="167" formatCode="dd\\-mm\\-yyyy\\ hh:mm"/></numFmts>`
  + `<fonts count="6">${fuente(11)}${fuente(12, "<b/>")}${fuente(14, "<b/>")}${fuente(9, "<i/>", '<color rgb="FF64748B"/>')}${fuente(11, "<b/>", '<color rgb="FFFFFFFF"/>')}${fuente(11, "<b/>")}</fonts>`
  + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E40AF"/><bgColor indexed="64"/></patternFill></fill></fills>`
  + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="12">${xf(0, 0)}${xf(0, 1)}${xf(0, 2)}${xf(0, 3)}${xf(0, 4, 2, '<alignment vertical="center" wrapText="1"/>')}${xf(164, 0)}${xf(165, 0)}${xf(166, 0)}${xf(167, 0)}${xf(0, 5)}${xf(164, 5)}${xf(165, 5)}</cellXfs>`
  + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const TABLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });

/** ZIP con tamaños en la cabecera de cada archivo: LibreOffice rechaza los .xlsx que los llevan al final (ZIP por flujo). */
class Paquete {
  private entradas: { nombre: Uint8Array; crc: number; largo: number; comprimido: Uint8Array[]; tamano: number }[] = [];

  /** Devuelve una función que agrega texto al archivo; `fin` lo cierra. */
  archivo(nombre: string) {
    const e = { nombre: strToU8(nombre), crc: 0xffffffff, largo: 0, comprimido: [] as Uint8Array[], tamano: 0 };
    this.entradas.push(e);
    const d = new Deflate({ level: 6 }, (b) => { e.comprimido.push(b); e.tamano += b.length; });
    return (texto: string, fin = false) => {
      const b = strToU8(texto);
      for (const x of b) e.crc = TABLA_CRC[(e.crc ^ x) & 255] ^ (e.crc >>> 8);
      e.largo += b.length;
      d.push(b, fin);
    };
  }

  cerrar(): Buffer {
    const partes: Uint8Array[] = [], indice: Uint8Array[] = [];
    let pos = 0;
    for (const e of this.entradas) {
      const comun = Buffer.alloc(26); // versión 2.0, sin marcas, deflate, 1-1-1980
      comun.writeUInt16LE(20, 0); comun.writeUInt16LE(8, 4); comun.writeUInt16LE(0x21, 8);
      comun.writeUInt32LE(~e.crc >>> 0, 10); comun.writeUInt32LE(e.tamano, 14); comun.writeUInt32LE(e.largo, 18); comun.writeUInt16LE(e.nombre.length, 22);
      const final = Buffer.alloc(14); final.writeUInt32LE(pos, 10);
      indice.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), comun, final, e.nombre);
      partes.push(Buffer.from([0x50, 0x4b, 3, 4]), comun, e.nombre, ...e.comprimido);
      pos += 30 + e.nombre.length + e.tamano;
    }
    const n = this.entradas.length, fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(n, 8); fin.writeUInt16LE(n, 10); fin.writeUInt32LE(indice.reduce((s, b) => s + b.length, 0), 12); fin.writeUInt32LE(pos, 16);
    return Buffer.concat([...partes, ...indice, fin]);
  }
}

export function escribirXlsx(hojas: Hoja[], autor: string): Buffer {
  const zip = new Paquete();
  const archivo = (nombre: string) => zip.archivo(nombre);
  // Nombres de hoja: hasta 31 caracteres, sin símbolos reservados y sin repetirse.
  const nombres: string[] = [];
  for (const h of hojas) {
    const base = h.nombre.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).replace(/^'|'$/g, " ") || "Hoja";
    let n = base;
    for (let i = 2; nombres.some((x) => x.toLowerCase() === n.toLowerCase()); i++) n = `${base.slice(0, 27)} (${i})`;
    nombres.push(n);
  }
  archivo("[Content_Types].xml")(`${X}<Types xmlns="${PAQ}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`, true);
  archivo("_rels/.rels")(`${X}<Relationships xmlns="${PAQ}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${PAQ}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`, true);
  archivo("docProps/core.xml")(`${X}<cp:coreProperties xmlns:cp="${PAQ}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>${esc(autor)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`, true);
  const filtros = hojas.map((h, i) => (h.filtro ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(nombres[i].replace(/'/g, "''"))}'!$A$${h.filtro.fila}:$${letra(h.anchos.length)}$${h.filtro.ultima}</definedName>` : "")).join("");
  archivo("xl/workbook.xml")(`${X}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${nombres.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${filtros ? `<definedNames>${filtros}</definedNames>` : ""}</workbook>`, true);
  archivo("xl/_rels/workbook.xml.rels")(`${X}<Relationships xmlns="${PAQ}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${hojas.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`, true);
  archivo("xl/styles.xml")(ESTILOS, true);
  hojas.forEach((h, i) => {
    const sale = archivo(`xl/worksheets/sheet${i + 1}.xml`);
    const cols = h.anchos.map((_, c) => letra(c + 1));
    let t = `${X}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ""}>${h.inmovilizar ? `<pane ySplit="${h.inmovilizar}" topLeftCell="A${h.inmovilizar + 1}" activePane="bottomLeft" state="frozen"/>` : ""}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${h.anchos.map((a, c) => `<col min="${c + 1}" max="${c + 1}" width="${a}" customWidth="1"/>`).join("")}</cols><sheetData>`;
    let n = 0;
    for (const fila of h.filas()) {
      n++;
      t += `<row r="${n}">`;
      fila.forEach(({ v, s }, c) => {
        const a = `<c r="${cols[c]}${n}"${s ? ` s="${s}"` : ""}`;
        if (typeof v === "number" && Number.isFinite(v)) t += `${a}><v>${v}</v></c>`;
        else if (typeof v === "string" && v !== "") t += `${a} t="inlineStr"><is><t xml:space="preserve">${esc(v.slice(0, 32_767))}</t></is></c>`;
      });
      t += "</row>";
      if (t.length > 65_536) { sale(t); t = ""; }
    }
    sale(`${t}</sheetData>${h.filtro ? `<autoFilter ref="A${h.filtro.fila}:${letra(h.anchos.length)}${h.filtro.ultima}"/>` : ""}</worksheet>`, true);
  });
  return zip.cerrar();
}
