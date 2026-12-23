import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { crearSesion, getUsuario, hashPassword, recordarEquipo, verificarPassword, validarFortaleza } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { desbloquear, reservarCambio } from "@/lib/limites";

export const POST = ruta(async (req) => {
  const u = await getUsuario();
  if (!u) throw new AppError("Sesión no válida", 401);
  const { actual, nueva } = await cuerpo(req, z.object({ actual: z.string().min(1).max(200), nueva: z.string().max(200) }));
  const err = validarFortaleza(nueva);
  if (err) throw new AppError(err);
  if (await reservarCambio(u.id)) throw new AppError("Demasiados intentos. Espere 15 minutos.", 429);
  const { passwordHash: anterior } = await prisma.usuario.findUniqueOrThrow({ where: { id: u.id } });
  if (!(await verificarPassword(anterior, actual))) throw new AppError("La contraseña actual no es correcta");
  if (nueva === actual) throw new AppError("La nueva contraseña debe ser distinta de la actual");
  const passwordHash = await hashPassword(nueva);
  await prisma.$transaction(async (tx) => {
    const r = await tx.usuario.updateMany({ where: { id: u.id, passwordHash: anterior }, data: { passwordHash, debeCambiarClave: false } });
    if (!r.count) throw new AppError("La contraseña cambió mientras se procesaba la solicitud. Ingrese nuevamente.", 409);
    // Se cierran todas las sesiones, incluida ésta: el navegador actual recibe un token nuevo.
    const { count } = await tx.sesion.deleteMany({ where: { usuarioId: u.id } });
    await crearSesion(u.id, tx);
    await desbloquear(tx, u);
    await auditar(tx, u, "CAMBIO_CLAVE", "Usuario", u.id, `Cambio de contraseña; ${count} sesión(es) cerrada(s)`);
  });
  await recordarEquipo({ id: u.id, passwordHash });
  return { ok: true };
});
