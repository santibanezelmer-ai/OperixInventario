import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam, zId, zIdOpt, zTextoOpt, zBool } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { incorporarActivos, incorporarProductos } from "@/lib/compras";

const schema = z.discriminatedUnion("destino", [
  z.object({
    destino: z.literal("ACTIVO"), lineaId: zId, clasificacionId: zId, centroCostoId: zId, ubicacionId: zIdOpt, responsableId: zIdOpt,
    vidaUtilMeses: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().max(1200).nullable()), descripcion: zTextoOpt(300), prestable: zBool,
  }),
  z.object({ destino: z.literal("PRODUCTO"), bodegaId: zId, lineas: z.array(z.object({ lineaId: zId, productoId: zId })).min(1, "Asocie al menos una línea a un producto") }),
]);

/** Incorpora líneas de un documento como bienes (activo fijo) o como existencias de bodega. */
export const POST = ruta(async (req, ctx) => {
  const docId = await idParam(ctx);
  const d = await cuerpo(req, schema);
  if (d.destino === "ACTIVO") {
    const u = await requerirApi("activos.crear");
    verificarCentro(u, d.centroCostoId);
    const ids = await incorporarActivos(docId, d.lineaId, d, u);
    return { mensaje: `${ids.length} bien(es) incorporado(s) al patrimonio` };
  }
  const u = await requerirApi("bodegas.operar");
  const b = await prisma.bodega.findUnique({ where: { id: d.bodegaId } });
  if (!b) throw new AppError("Bodega no encontrada");
  verificarCentro(u, b.centroCostoId);
  const m = await incorporarProductos(docId, d.bodegaId, d.lineas, u);
  return { mensaje: `Entrada ${m.numero} registrada en bodega` };
});
