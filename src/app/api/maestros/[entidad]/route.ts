import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { obtenerMaestro } from "@/lib/maestros";
import { auditar } from "@/lib/audit";

type Ctx = { params: Promise<{ entidad: string }> };

export const GET = ruta<Ctx>(async (req, ctx) => {
  const m = obtenerMaestro((await ctx.params).entidad);
  const u = await requerirApi(...m.permisoVer);
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const where: Record<string, unknown> = {};
  if (q) where.OR = m.busqueda.map((c) => ({ [c]: { contains: q, mode: "insensitive" } }));
  if (m.campoCentro && u.centros) where[m.campoCentro] = { in: u.centros };
  return { items: await m.modelo(prisma).findMany({ where, include: m.include, orderBy: m.orderBy, take: 500 }) };
});

export const POST = ruta<Ctx>(async (req, ctx) => {
  const nombre = (await ctx.params).entidad;
  const m = obtenerMaestro(nombre);
  const u = await requerirApi(m.permisoEditar);
  let data = await cuerpo(req, m.schema) as Record<string, unknown>;
  if (m.preparar) data = await m.preparar(data);
  if (m.campoCentro && m.campoCentro !== "id") verificarCentro(u, data[m.campoCentro] as number);
  const creado = await prisma.$transaction(async (tx) => {
    const r = await m.modelo(tx).create({ data });
    await auditar(tx, u, "CREAR", nombre, r.id, `Creación de ${m.singular}: ${String(data.nombre ?? data.razonSocial ?? data.codigo ?? r.id)}`, null, data);
    return r;
  });
  return { id: creado.id, mensaje: `${m.singular[0].toUpperCase()}${m.singular.slice(1)} creado(a)` };
});
