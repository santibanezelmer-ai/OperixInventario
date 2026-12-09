import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam, zActivo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { z } from "zod";
import { zTexto, zIdOpt, zBool } from "@/lib/api";

const schema = z.object({
  codigo: z.string().trim().min(1).max(30).transform((s) => s.toUpperCase()),
  nombre: zTexto(150),
  cuentaActivoId: zIdOpt, cuentaDepAcumId: zIdOpt, cuentaGastoDepId: zIdOpt,
  vidaUtilMeses: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().max(1200).nullable()),
  depreciable: zBool, activa: zActivo,
});

export const PUT = ruta(async (req, ctx) => {
  const u = await requerirApi("clasificador.gestionar");
  const id = await idParam(ctx);
  const d = await cuerpo(req, schema);
  const antes = await prisma.clasificacion.findUnique({ where: { id } });
  if (!antes) throw new AppError("Clasificación no encontrada", 404);
  await prisma.$transaction(async (tx) => {
    const r = await tx.clasificacion.update({ where: { id }, data: d });
    await auditar(tx, u, "ACTUALIZAR", "Clasificacion", id, `Modificación de clasificación ${r.codigo}`, antes, r);
  });
  return { id, mensaje: "Clasificación actualizada" };
});

export const DELETE = ruta(async (_req, ctx) => {
  const u = await requerirApi("clasificador.gestionar");
  const id = await idParam(ctx);
  const c = await prisma.clasificacion.findUnique({ where: { id }, include: { _count: { select: { hijos: true, activos: true } } } });
  if (!c) throw new AppError("Clasificación no encontrada", 404);
  if (c._count.hijos || c._count.activos) throw new AppError("No se puede eliminar: tiene subniveles o bienes asociados. Desactívela en su lugar.", 409);
  await prisma.$transaction(async (tx) => {
    await tx.clasificacion.delete({ where: { id } });
    await auditar(tx, u, "ELIMINAR", "Clasificacion", id, `Eliminación de clasificación ${c.codigo} ${c.nombre}`, c);
  });
  return { ok: true, mensaje: "Clasificación eliminada" };
});
