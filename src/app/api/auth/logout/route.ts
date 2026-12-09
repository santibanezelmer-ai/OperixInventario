import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { cerrarSesion, getUsuario } from "@/lib/auth";
import { auditar } from "@/lib/audit";

export const POST = ruta(async () => {
  const u = await getUsuario();
  await cerrarSesion();
  if (u) await auditar(prisma, u, "LOGOUT", "Sesion", u.id, "Cierre de sesión");
  return { ok: true };
});
