import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { guardarGarantia } from "@/lib/mantenciones";
import { schemaGarantia } from "@/lib/schemas-garantia";

export const PUT = ruta(async (req, ctx) => {
  const u = await requerirApi("mantenciones.gestionar");
  await guardarGarantia(await idParam(ctx), await cuerpo(req, schemaGarantia), u);
  return { mensaje: "Garantía actualizada" };
});

export const DELETE = ruta(async (_req, ctx) => {
  const u = await requerirApi("mantenciones.gestionar");
  const id = await idParam(ctx);
  const g = await prisma.garantia.findUnique({ where: { id }, include: { activo: true, _count: { select: { archivos: true } } } });
  if (!g) throw new AppError("Garantía no encontrada", 404);
  verificarCentro(u, g.activo.centroCostoId);
  if (g._count.archivos) throw new AppError("Elimine primero los documentos adjuntos de la garantía");
  await prisma.$transaction(async (tx) => {
    await tx.garantia.delete({ where: { id } });
    await auditar(tx, u, "ELIMINAR", "Garantia", id, `Garantía de ${g.activo.codigo} eliminada`, g);
  });
  return { mensaje: "Garantía eliminada" };
});
