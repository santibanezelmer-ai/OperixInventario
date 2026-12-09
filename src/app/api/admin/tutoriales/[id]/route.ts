import { prisma } from "@/lib/db";
import { ruta, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { eliminarArchivoFisico } from "@/lib/storage";

export const DELETE = ruta(async (_req, ctx) => {
  const u = await requerirApi("admin.tutoriales");
  const id = await idParam(ctx);
  const t = await prisma.tutorial.findUnique({ where: { id }, include: { archivo: true } });
  if (!t) throw new AppError("Tutorial no encontrado", 404);
  await prisma.$transaction(async (tx) => {
    await tx.tutorial.delete({ where: { id } });
    if (t.archivo) await tx.archivo.delete({ where: { id: t.archivo.id } });
    await auditar(tx, u, "ELIMINAR", "Tutorial", id, `Tutorial «${t.titulo}» eliminado`);
  });
  if (t.archivo) await eliminarArchivoFisico(t.archivo.rutaRelativa);
  return { mensaje: "Tutorial eliminado" };
});
