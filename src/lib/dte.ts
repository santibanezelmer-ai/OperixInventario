import { XMLParser } from "fast-xml-parser";
import { AppError } from "./errors";
import { normalizarRut } from "./rut";

/** Documento tributario electrónico (formato SII Chile) normalizado. */
export interface DteLeido {
  tipoDte: number;
  tipo: "FACTURA" | "FACTURA_EXENTA" | "GUIA_DESPACHO" | "BOLETA" | "OTRO";
  folio: string;
  fecha: string; // AAAA-MM-DD
  emisor: { rut: string; razonSocial: string; giro: string | null; direccion: string | null; comuna: string | null };
  receptorRut: string | null;
  montoNeto: number;
  montoExento: number;
  iva: number;
  montoTotal: number;
  ordenCompra: string | null;
  lineas: { numeroLinea: number; codigoItem: string | null; descripcion: string; cantidad: number; unidad: string | null; precioUnitario: number; montoTotal: number }[];
}

const TIPOS: Record<number, DteLeido["tipo"]> = { 33: "FACTURA", 34: "FACTURA_EXENTA", 52: "GUIA_DESPACHO", 39: "BOLETA", 41: "BOLETA" };
const arr = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const num = (v: unknown) => (v === undefined || v === null || v === "" ? 0 : Number(String(v).replace(",", ".")));
const txt = (v: unknown) => (v === undefined || v === null ? null : String(v).trim() || null);

/** Busca recursivamente el primer nodo con la clave indicada. */
function buscar(o: unknown, clave: string): unknown {
  if (!o || typeof o !== "object") return undefined;
  const r = o as Record<string, unknown>;
  if (clave in r) return r[clave];
  for (const v of Object.values(r)) {
    const x = buscar(Array.isArray(v) ? v[0] : v, clave);
    if (x !== undefined) return x;
  }
  return undefined;
}

/** Interpreta un XML de DTE (EnvioDTE o DTE individual). Si hay varios documentos, devuelve todos. */
export function leerDte(xml: string): DteLeido[] {
  if (xml.length > 5_000_000) throw new AppError("El XML supera el tamaño permitido");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new AppError("XML no permitido (contiene declaraciones DOCTYPE/ENTITY)");
  let raiz: unknown;
  try {
    raiz = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: true, processEntities: false }).parse(xml);
  } catch {
    throw new AppError("El archivo no es un XML válido");
  }
  const docs = arr(buscar(raiz, "DTE") as unknown).map((d) => buscar(d, "Documento")).filter(Boolean);
  if (!docs.length) {
    const d = buscar(raiz, "Documento");
    if (d) docs.push(d);
  }
  if (!docs.length) throw new AppError("No se encontró un documento tributario electrónico (nodo Documento) en el XML");

  return docs.map((doc) => {
    const enc = buscar(doc, "Encabezado") as Record<string, Record<string, unknown>> | undefined;
    if (!enc) throw new AppError("El DTE no contiene encabezado");
    const id = enc.IdDoc ?? {};
    const em = enc.Emisor ?? {};
    const tot = enc.Totales ?? {};
    const rec = enc.Receptor ?? {};
    const tipoDte = num(id.TipoDTE);
    const rut = normalizarRut(String(em.RUTEmisor ?? ""));
    if (!rut) throw new AppError("RUT del emisor inválido en el XML");
    const fecha = String(id.FchEmis ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new AppError("Fecha de emisión inválida en el XML");
    const refs = arr((doc as Record<string, unknown>).Referencia as Record<string, unknown> | Record<string, unknown>[] | undefined);
    const oc = refs.find((r) => String(r.TpoDocRef) === "801");
    const lineas = arr((doc as Record<string, unknown>).Detalle as Record<string, unknown> | Record<string, unknown>[] | undefined).map((l, i) => {
      const cdg = arr(l.CdgItem as Record<string, unknown> | Record<string, unknown>[] | undefined)[0];
      const cantidad = num(l.QtyItem) || 1;
      const monto = num(l.MontoItem);
      return {
        numeroLinea: num(l.NroLinDet) || i + 1,
        codigoItem: txt(cdg?.VlrCodigo),
        descripcion: [txt(l.NmbItem), txt(l.DscItem)].filter(Boolean).join(" — ").slice(0, 500) || `Ítem ${i + 1}`,
        cantidad,
        unidad: txt(l.UnmdItem),
        precioUnitario: num(l.PrcItem) || (cantidad ? monto / cantidad : monto),
        montoTotal: monto,
      };
    });
    return {
      tipoDte, tipo: TIPOS[tipoDte] ?? "OTRO", folio: String(id.Folio ?? "").trim(), fecha,
      emisor: { rut, razonSocial: String(em.RznSoc ?? em.RznSocEmisor ?? "").trim() || rut, giro: txt(em.GiroEmis ?? em.GiroEmisor), direccion: txt(em.DirOrigen), comuna: txt(em.CmnaOrigen) },
      receptorRut: normalizarRut(String(rec.RUTRecep ?? "")),
      montoNeto: num(tot.MntNeto), montoExento: num(tot.MntExe), iva: num(tot.IVA), montoTotal: num(tot.MntTotal),
      ordenCompra: oc ? txt(oc.FolioRef) : null,
      lineas,
    };
  });
}
