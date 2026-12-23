import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { crearSesion, hashPassword, verificarPassword, MAX_INTENTOS, MINUTOS_BLOQUEO } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { ZONA } from "@/lib/zona";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(150), password: z.string().min(1).max(200) });
let hashFicticio: string | null = null;

export const POST = ruta(async (req) => {
  const { email, password } = await cuerpo(req, schema);
  const u = await prisma.usuario.findUnique({ where: { email } });
  if (!u) {
    // Igualar tiempos de respuesta para no revelar si el usuario existe.
    hashFicticio ??= await hashPassword("operix-no-existe");
    await verificarPassword(hashFicticio, password);
    await auditar(prisma, null, "LOGIN_FALLIDO", "Sesion", null, `Intento de ingreso con correo no registrado: ${email}`);
    throw new AppError("Correo o contraseña incorrectos", 401);
  }
  if (u.bloqueadoHasta && u.bloqueadoHasta > new Date())
    throw new AppError(`Cuenta bloqueada temporalmente por intentos fallidos. Intente después de las ${u.bloqueadoHasta.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: ZONA })}.`, 423);
  if (!u.activo) throw new AppError("La cuenta está desactivada. Contacte al administrador.", 403);
  if (!(await verificarPassword(u.passwordHash, password))) {
    const intentos = u.intentosFallidos + 1;
    const bloquear = intentos >= MAX_INTENTOS;
    await prisma.usuario.update({
      where: { id: u.id },
      data: { intentosFallidos: bloquear ? 0 : intentos, bloqueadoHasta: bloquear ? new Date(Date.now() + MINUTOS_BLOQUEO * 60_000) : null },
    });
    await auditar(prisma, { id: u.id }, "LOGIN_FALLIDO", "Sesion", u.id, bloquear ? "Cuenta bloqueada por intentos fallidos" : `Contraseña incorrecta (intento ${intentos})`);
    throw new AppError("Correo o contraseña incorrectos", 401);
  }
  await prisma.usuario.update({ where: { id: u.id }, data: { intentosFallidos: 0, bloqueadoHasta: null, ultimoAcceso: new Date() } });
  await prisma.sesion.deleteMany({ where: { expiraEn: { lt: new Date() } } });
  await crearSesion(u.id);
  await auditar(prisma, { id: u.id }, "LOGIN", "Sesion", u.id, "Ingreso al sistema");
  return { ok: true, debeCambiarClave: u.debeCambiarClave };
});
