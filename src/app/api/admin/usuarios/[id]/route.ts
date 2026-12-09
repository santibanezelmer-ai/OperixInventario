import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { normalizarRut } from "@/lib/rut";
import { schemaUsuario } from "@/lib/schemas-admin";

export const PUT = ruta(async (req, ctx) => {
  const u = await requerirApi("admin.usuarios");
  const id = await idParam(ctx);
  const d = await cuerpo(req, schemaUsuario);
  const rut = d.rut ? normalizarRut(d.rut) : null;
  if (d.rut && !rut) throw new AppError("RUT inválido");
  if (id === u.id && !d.activo) throw new AppError("No puede desactivar su propia cuenta");
  await prisma.$transaction(async (tx) => {
    const antes = await tx.usuario.findUnique({ where: { id }, include: { centros: true, rol: true } });
    if (!antes) throw new AppError("Usuario no encontrado", 404);
    if (id === u.id && antes.rolId !== d.rolId) throw new AppError("No puede cambiar su propio rol");
    if (antes.rol.codigo === "ADMIN" && (antes.rolId !== d.rolId || !d.activo)) {
      const admins = await tx.usuario.count({ where: { activo: true, rol: { codigo: "ADMIN" }, id: { not: id } } });
      if (!admins) throw new AppError("Debe existir al menos otro administrador activo");
    }
    await tx.usuarioCentroCosto.deleteMany({ where: { usuarioId: id } });
    await tx.usuario.update({ where: { id }, data: { nombre: d.nombre, email: d.email, rut, rolId: d.rolId, activo: d.activo, centros: { create: d.centros.map((c) => ({ centroCostoId: c })) } } });
    if (!d.activo || antes.rolId !== d.rolId) await tx.sesion.deleteMany({ where: { usuarioId: id } });
    await auditar(tx, u, "EDITAR", "Usuario", id, `Usuario ${d.email} modificado`, { nombre: antes.nombre, email: antes.email, rolId: antes.rolId, activo: antes.activo, centros: antes.centros.map((c) => c.centroCostoId) }, d);
  });
  return { mensaje: "Usuario actualizado" };
});
