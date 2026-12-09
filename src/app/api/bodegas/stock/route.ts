import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zId } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { auditar } from "@/lib/audit";

/** Stock mínimo específico por bodega (vacío = usar el mínimo general del producto). */
export const PUT = ruta(async (req) => {
  const u = await requerirApi("bodegas.gestionar");
  const d = await cuerpo(req, z.object({ bodegaId: zId, productoId: zId, stockMinimo: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(0).nullable()) }));
  const b = await prisma.bodega.findUnique({ where: { id: d.bodegaId } });
  if (!b) throw new AppError("Bodega no encontrada", 404);
  verificarCentro(u, b.centroCostoId);
  await prisma.stockBodega.upsert({
    where: { bodegaId_productoId: { bodegaId: d.bodegaId, productoId: d.productoId } },
    create: { bodegaId: d.bodegaId, productoId: d.productoId, stockMinimo: d.stockMinimo === null ? null : new Prisma.Decimal(d.stockMinimo) },
    update: { stockMinimo: d.stockMinimo === null ? null : new Prisma.Decimal(d.stockMinimo) },
  });
  await auditar(prisma, u, "ACTUALIZAR", "StockBodega", `${d.bodegaId}-${d.productoId}`, `Stock mínimo por bodega actualizado`, null, d);
  return { mensaje: "Stock mínimo actualizado" };
});
