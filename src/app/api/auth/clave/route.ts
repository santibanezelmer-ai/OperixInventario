import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { getUsuario, hashPassword, verificarPassword, validarFortaleza } from "@/lib/auth";
import { auditar } from "@/lib/audit";

export const POST = ruta(async (req) => {
  const u = await getUsuario();
  if (!u) throw new AppError("Sesión no válida", 401);
  const { actual, nueva } = await cuerpo(req, z.object({ actual: z.string().min(1), nueva: z.string().max(200) }));
  const db = await prisma.usuario.findUniqueOrThrow({ where: { id: u.id } });
  if (!(await verificarPassword(db.passwordHash, actual))) throw new AppError("La contraseña actual no es correcta");
  const err = validarFortaleza(nueva);
  if (err) throw new AppError(err);
  if (await verificarPassword(db.passwordHash, nueva)) throw new AppError("La nueva contraseña debe ser distinta de la actual");
  await prisma.usuario.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(nueva), debeCambiarClave: false } });
  await auditar(prisma, u, "CAMBIO_CLAVE", "Usuario", u.id, "Cambio de contraseña");
  return { ok: true };
});
