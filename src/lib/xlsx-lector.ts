/**
 * Lector liviano de la primera hoja de un .xlsx. ExcelJS crea un objeto por celda y 5.000 filas agotan la memoria de
 * un Worker (128 MB); aquí sólo se conservan los valores. Lee textos, números, fechas, lógicos y resultados de fórmulas.
 */
import { strFromU8, unzipSync } from "fflate";

export type Valor = string | number | Date | boolean | null;
const MAX_DESCOMPRIMIDO = 60 * 1024 * 1024;

const ENT: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const texto = (s: string) => {
  if (s.includes("&")) s = s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, h, d, n) => (n ? ENT[n.toLowerCase()] : String.fromCodePoint(h ? parseInt(h, 16) : Number(d))));
  return s.includes("_x") ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : s;
};
const attr = (s: string, n: string) => new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s)?.slice(1).find((x) => x !== undefined);
/** Texto de un <si> o <is>: une los tramos con formato y descarta la guía fonética. */
const textoRico = (s: string) => {
  let r = "";
  for (const m of s.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)) r += m[1];
  return texto(r);
};
const columna = (ref: string) => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n; };
const esFormatoFecha = (id: number, propios: Map<number, string>) => {
  const f = propios.get(id);
  if (f === undefined) return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);
  return /[dmyhs]/i.test(f.replace(/"[^"]*"|\[(?!h+\]|m+\]|s+\])[^\]]*\]|\\.|_./gi, ""));
};

/** Recorre las filas con datos: número de fila y valores por columna (1 = A). `fn` devuelve false para detenerse. */
export function recorrerHoja(buf: Uint8Array, fn: (fila: number, valores: Map<number, Valor>) => boolean | void) {
  const extraer = (nombres: string[]) => {
    const r = unzipSync(buf, { filter: (f) => {
      if (!nombres.includes(f.name)) return false;
      if (f.originalSize > MAX_DESCOMPRIMIDO) throw new Error("Hoja demasiado grande");
      return true;
    } });
    return nombres.map((n) => (r[n] ? strFromU8(r[n]) : ""));
  };
  const [libro, relaciones, estilos, compartidos] = extraer(["xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/sharedStrings.xml"]);
  const hoja = /<(?:\w+:)?sheet\s([^>]*)>/.exec(libro)?.[1];
  const rid = hoja && attr(hoja, "\\w+:id");
  let destino: string | undefined;
  for (const m of relaciones.matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)) if (attr(m[1], "Id") === rid) destino = attr(m[1], "Target");
  if (!destino) throw new Error("El libro no tiene hojas");
  const [xml] = extraer([destino.startsWith("/") ? destino.slice(1) : `xl/${destino.replace(/^\.\//, "")}`]);
  if (!xml) throw new Error("El libro no tiene hojas");

  const base1904 = /<(?:\w+:)?workbookPr\b[^>]*date1904\s*=\s*["'](?:1|true)["']/.test(libro) ? 1462 : 0;
  const propios = new Map<number, string>();
  for (const m of estilos.matchAll(/<(?:\w+:)?numFmt\s([^>]*)>/g)) propios.set(Number(attr(m[1], "numFmtId")), texto(attr(m[1], "formatCode") ?? ""));
  const xfs = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(estilos)?.[1] ?? "";
  const fechas = [...xfs.matchAll(/<(?:\w+:)?xf\s([^>]*)>/g)].map((m) => esFormatoFecha(Number(attr(m[1], "numFmtId") ?? 0), propios));
  const cadenas: string[] = [];
  for (const m of compartidos.matchAll(/<(?:\w+:)?si\s*(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)) cadenas.push(textoRico(m[1] ?? ""));

  let anterior = 0;
  for (const f of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const fila = Number(attr(f[1], "r")) || anterior + 1;
    anterior = fila;
    const valores = new Map<number, Valor>();
    let col = 0;
    for (const c of (f[2] ?? "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(c[1], "r");
      col = ref ? columna(ref) : col + 1;
      if (!c[2]) continue;
      const tipo = attr(c[1], "t") ?? "n";
      const v = tipo === "inlineStr" ? undefined : /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2])?.[1];
      let valor: Valor = null;
      if (tipo === "inlineStr") valor = textoRico(c[2]);
      else if (v === undefined || tipo === "e") valor = null;
      else if (tipo === "s") valor = cadenas[Number(v)] ?? null;
      else if (tipo === "str") valor = texto(v);
      else if (tipo === "b") valor = v.trim() === "1";
      else if (tipo === "d") { const d = new Date(/T/.test(v) && !/Z$/.test(v) ? `${v}Z` : v); valor = Number.isNaN(d.getTime()) ? null : d; }
      else {
        const n = Number(v);
        if (v.trim() !== "" && Number.isFinite(n)) valor = fechas[Number(attr(c[1], "s") ?? 0)] ? new Date(Math.round((n + base1904 - 25569) * 86_400_000)) : n;
      }
      if (typeof valor === "string") valor = valor.trim() || null;
      if (valor !== null) valores.set(col, valor);
    }
    if (valores.size && fn(fila, valores) === false) return;
  }
}
