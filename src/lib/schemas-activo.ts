import { z } from "zod";
import { zTexto, zTextoOpt, zId, zIdOpt, zFecha, zMonto, zBool } from "./api";

export const schemaActivo = z.object({
  codigo: zTextoOpt(40),
  descripcion: zTexto(300),
  marca: zTextoOpt(80),
  modelo: zTextoOpt(80),
  serie: zTextoOpt(80),
  clasificacionId: zId,
  proveedorId: zIdOpt,
  documentoId: zIdOpt,
  fechaAdquisicion: zFecha,
  valorAdquisicion: zMonto,
  valorResidual: zMonto.default(0),
  depreciacionAcumulada: zMonto.default(0),
  vidaUtilMeses: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().max(1200).nullable()),
  depreciable: zBool,
  centroCostoId: zId,
  ubicacionId: zIdOpt,
  responsableId: zIdOpt,
  estadoConservacion: z.enum(["BUENO", "REGULAR", "MALO"]).default("BUENO"),
  prestable: zBool,
  observaciones: zTextoOpt(1000),
  cantidad: z.coerce.number().int().min(1).max(500).default(1),
});

/** Extrae el código de un bien desde el contenido leído (URL del QR, código de barras o texto). */
export function extraerCodigo(texto: string): string {
  const t = texto.trim();
  const m = /\/q\/([^/?#\s]+)/.exec(t);
  return decodeURIComponent(m ? m[1] : t).toUpperCase();
}
