import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { requerirApi } from "@/lib/auth";

/** Búsqueda rápida de bienes para selectores (máx. 20 resultados). */
export const GET = ruta(async (req) => {
  const u = await requerirApi("activos.ver", "movimientos.solicitar", "bajas.solicitar", "prestamos.solicitar", "mantenciones.gestionar", "consultas.usar");
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const ids = sp.get("ids")?.split(",").map(Number).filter((n) => n > 0);
  const soloPrestables = sp.get("prestable") === "1";
  const items = await prisma.activo.findMany({
    where: {
      situacion: { not: "DADO_DE_BAJA" },
      ...(u.centros ? { centroCostoId: { in: u.centros } } : {}),
      ...(soloPrestables ? { prestable: true, situacion: { in: ["VIGENTE", "EN_PRESTAMO", "EN_MANTENCION"] } } : {}),
      ...(ids?.length ? { id: { in: ids } } : q ? { OR: [{ codigo: { contains: q, mode: "insensitive" } }, { descripcion: { contains: q, mode: "insensitive" } }, { serie: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { codigo: "asc" }, take: 20,
    select: { id: true, codigo: true, descripcion: true, situacion: true, centroCosto: { select: { nombre: true } } },
  });
  return { items };
});
