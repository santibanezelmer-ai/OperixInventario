import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, hashPassword, validarFortaleza } from "@/lib/auth";
import { auditar } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string; accion: string }> };
const schema = z.object({ clave: z.string().optional() });

/** Acciones de seguridad: restablecer contraseña, desbloquear y cerrar sesiones. */
export const POST = ruta<Ctx>(async (req, ctx) => {
  const u = await requerirApi("admin.usuarios");
  const { id: idTxt, accion } = await ctx.params;
  const id = Number(idTxt);
  const usr = await prisma.usuario.findUnique({ where: { id } });
  if (!usr) throw new AppError("Usuario no encontrado", 404);
  const b = await cuerpo(req, schema);
  if (accion === "clave") {
    const err = validarFortaleza(b.clave ?? "");
    if (err) throw new AppError(err);
    await prisma.$transaction(async (tx) => {
      await tx.usuario.update({ where: { id }, data: { passwordHash: await hashPassword(b.clave!), debeCambiarClave: true, intentosFallidos: 0, bloqueadoHasta: null } });
      await tx.sesion.deleteMany({ where: { usuarioId: id } });
      await auditar(tx, u, "RESTABLECER_CLAVE", "Usuario", id, `Contraseña restablecida para ${usr.email}`);
    });
    return { mensaje: "Contraseña restablecida. El usuario deberá cambiarla al ingresar." };
  }
  if (accion === "desbloquear") {
    await prisma.usuario.update({ where: { id }, data: { intentosFallidos: 0, bloqueadoHasta: null } });
    await auditar(prisma, u, "DESBLOQUEAR", "Usuario", id, `Cuenta ${usr.email} desbloqueada`);
    return { mensaje: "Cuenta desbloqueada" };
  }
  if (accion === "sesiones") {
    const r = await prisma.sesion.deleteMany({ where: { usuarioId: id } });
    await auditar(prisma, u, "CERRAR_SESIONES", "Usuario", id, `${r.count} sesión(es) de ${usr.email} cerradas`);
    return { mensaje: `${r.count} sesión(es) cerrada(s)` };
  }
  throw new AppError("Acción no válida", 404);
});
