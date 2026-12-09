import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { obtenerMaestro } from "@/lib/maestros";
import { auditar } from "@/lib/audit";

type Ctx = { params: Promise<{ entidad: string; id: string }> };

async function contexto(ctx: Ctx) {
  const p = await ctx.params;
  const id = Number(p.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError("Identificador inválido");
  return { nombre: p.entidad, m: obtenerMaestro(p.entidad), id };
}

export const PUT = ruta<Ctx>(async (req, ctx) => {
  const { nombre, m, id } = await contexto(ctx);
  const u = await requerirApi(m.permisoEditar);
  let data = await cuerpo(req, m.schema) as Record<string, unknown>;
  if (m.preparar) data = await m.preparar(data);
  if (nombre === "familias" && data.padreId === id) throw new AppError("Una familia no puede ser su propia familia superior");
  const antes = await m.modelo(prisma).findUnique({ where: { id } });
  if (!antes) throw new AppError("Registro no encontrado", 404);
  if (m.campoCentro) { verificarCentro(u, antes[m.campoCentro] as number); if (m.campoCentro !== "id") verificarCentro(u, data[m.campoCentro] as number); }
  await prisma.$transaction(async (tx) => {
    await m.modelo(tx).update({ where: { id }, data });
    await auditar(tx, u, "ACTUALIZAR", nombre, id, `Modificación de ${m.singular} #${id}`, antes, data);
  });
  return { id, mensaje: "Cambios guardados" };
});

export const DELETE = ruta<Ctx>(async (_req, ctx) => {
  const { nombre, m, id } = await contexto(ctx);
  const u = await requerirApi(m.permisoEditar);
  const antes = await m.modelo(prisma).findUnique({ where: { id } });
  if (!antes) throw new AppError("Registro no encontrado", 404);
  if (m.campoCentro) verificarCentro(u, antes[m.campoCentro] as number);
  try {
    await prisma.$transaction(async (tx) => {
      await m.modelo(tx).delete({ where: { id } });
      await auditar(tx, u, "ELIMINAR", nombre, id, `Eliminación de ${m.singular} #${id}`, antes);
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2003")
      throw new AppError(`No se puede eliminar: el registro tiene información asociada. Desactívelo en su lugar.`, 409);
    throw e;
  }
  return { ok: true, mensaje: "Registro eliminado" };
});
