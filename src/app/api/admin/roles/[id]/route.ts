import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam, zTexto, zTextoOpt } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { TODOS_LOS_PERMISOS } from "@/lib/permisos";

const schema = z.object({ nombre: zTexto(100), descripcion: zTextoOpt(300), permisos: z.array(z.enum(TODOS_LOS_PERMISOS as [string, ...string[]])).default([]) });

export const PUT = ruta(async (req, ctx) => {
  const u = await requerirApi("admin.roles");
  const id = await idParam(ctx);
  const d = await cuerpo(req, schema);
  await prisma.$transaction(async (tx) => {
    const rol = await tx.rol.findUnique({ where: { id }, include: { permisos: { include: { permiso: true } } } });
    if (!rol) throw new AppError("Rol no encontrado", 404);
    if (rol.codigo === "ADMIN" && d.permisos.length !== TODOS_LOS_PERMISOS.length) throw new AppError("El rol Administrador conserva siempre todos los permisos");
    if (rol.codigo === u.rolCodigo && !d.permisos.includes("admin.roles")) throw new AppError("No puede quitarse a sí mismo la administración de roles");
    const ps = await tx.permiso.findMany({ where: { codigo: { in: d.permisos } } });
    await tx.rolPermiso.deleteMany({ where: { rolId: id } });
    await tx.rolPermiso.createMany({ data: ps.map((p) => ({ rolId: id, permisoId: p.id })) });
    await tx.rol.update({ where: { id }, data: { nombre: d.nombre, descripcion: d.descripcion } });
    await auditar(tx, u, "EDITAR", "Rol", id, `Rol ${rol.codigo} actualizado (${ps.length} permisos)`, { permisos: rol.permisos.map((p) => p.permiso.codigo) }, { permisos: d.permisos });
  });
  return { mensaje: "Rol actualizado. Los cambios aplican a las sesiones de inmediato." };
});

export const DELETE = ruta(async (_req, ctx) => {
  const u = await requerirApi("admin.roles");
  const id = await idParam(ctx);
  const rol = await prisma.rol.findUnique({ where: { id }, include: { _count: { select: { usuarios: true } } } });
  if (!rol) throw new AppError("Rol no encontrado", 404);
  if (rol.sistema || rol.codigo === "ADMIN") throw new AppError("Los roles del sistema no pueden eliminarse");
  if (rol._count.usuarios) throw new AppError("El rol tiene usuarios asignados");
  await prisma.$transaction(async (tx) => {
    await tx.rolPermiso.deleteMany({ where: { rolId: id } });
    await tx.rol.delete({ where: { id } });
    await auditar(tx, u, "ELIMINAR", "Rol", id, `Rol ${rol.codigo} eliminado`);
  });
  return { mensaje: "Rol eliminado" };
});
