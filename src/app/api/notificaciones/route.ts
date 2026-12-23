import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { contarNoLeidas, requerirApi } from "@/lib/auth";

export const GET = ruta(async (req) => {
  if (req.nextUrl.searchParams.has("resumen")) return { noLeidas: await contarNoLeidas() };
  const u = await requerirApi();
  const [items, noLeidas] = await Promise.all([
    prisma.notificacion.findMany({ where: { usuarioId: u.id }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.notificacion.count({ where: { usuarioId: u.id, leida: false } }),
  ]);
  return { items, noLeidas };
});

export const POST = ruta(async (req) => {
  const u = await requerirApi();
  const b = await cuerpo(req, z.object({ id: z.number().int().optional(), todas: z.boolean().optional() }));
  await prisma.notificacion.updateMany({ where: { usuarioId: u.id, ...(b.todas ? {} : { id: b.id ?? -1 }) }, data: { leida: true } });
  return { ok: true };
});
