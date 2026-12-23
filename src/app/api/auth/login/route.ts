import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { crearSesion, equipoConocido, HASH_FICTICIO, infoCliente, recordarEquipo, verificarPassword } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { liberarIntento, reservarIntento } from "@/lib/limites";
import { ZONA } from "@/lib/zona";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(150), password: z.string().min(1).max(200) });

export const POST = ruta(async (req) => {
  const { email, password } = await cuerpo(req, schema);
  const u = await prisma.usuario.findUnique({ where: { email } });
  const intento = await reservarIntento(email, (await infoCliente()).ip, await equipoConocido(u));
  if (intento.bloqueo) {
    const hora = intento.bloqueo.hasta.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: ZONA });
    throw new AppError(`Demasiados intentos fallidos. Intente después de las ${hora}.`, intento.bloqueo.porDireccion ? 429 : 423);
  }
  // Mismo trabajo y misma respuesta exista o no la cuenta.
  const correcta = await verificarPassword(u?.passwordHash ?? HASH_FICTICIO, password);
  if (!u || !correcta) {
    const detalle = `intento ${intento.numero}${intento.numero >= intento.maximo ? "; origen bloqueado temporalmente" : ""}`;
    if (u) await auditar(prisma, { id: u.id }, "LOGIN_FALLIDO", "Sesion", u.id, `Contraseña incorrecta (${detalle})`);
    else if (intento.registrar) await auditar(prisma, null, "LOGIN_FALLIDO", "Sesion", null, `Intento de ingreso con correo no registrado: ${email} (${detalle})`);
    throw new AppError("Correo o contraseña incorrectos", 401);
  }
  // Sólo se informa a quien conoce la contraseña.
  if (!u.activo) throw new AppError("La cuenta está desactivada. Contacte al administrador.", 403);
  await prisma.$transaction(async (tx) => {
    // Si la contraseña cambió mientras se verificaba, este ingreso ya no vale. La fila queda tomada hasta crear la
    // sesión, de modo que un cambio simultáneo también la alcance al cerrar las sesiones.
    const r = await tx.usuario.updateMany({ where: { id: u.id, passwordHash: u.passwordHash, activo: true }, data: { ultimoAcceso: new Date() } });
    if (!r.count) throw new AppError("Correo o contraseña incorrectos", 401);
    await tx.sesion.deleteMany({ where: { expiraEn: { lt: new Date() } } });
    await crearSesion(u.id, tx);
    await auditar(tx, { id: u.id }, "LOGIN", "Sesion", u.id, "Ingreso al sistema");
  });
  await recordarEquipo(u);
  await liberarIntento(intento);
  return { ok: true, debeCambiarClave: u.debeCambiarClave };
});
