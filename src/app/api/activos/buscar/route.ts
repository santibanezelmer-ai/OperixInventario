import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { extraerCodigo } from "@/lib/schemas-activo";

/** Resuelve un código leído (QR, código de barras o texto) a un bien o a un producto de bodega. */
export const GET = ruta(async (req) => {
  const u = await requerirApi();
  const raw = req.nextUrl.searchParams.get("codigo") ?? "";
  const codigo = extraerCodigo(raw);
  if (!codigo) return { tipo: "ninguno" };
  if (u.permisos.includes("activos.ver")) {
    const a = await prisma.activo.findFirst({
      where: { OR: [{ codigo }, { serie: { equals: raw.trim(), mode: "insensitive" } }], ...(u.centros ? { centroCostoId: { in: u.centros } } : {}) },
      select: { id: true, codigo: true, descripcion: true, situacion: true, centroCosto: { select: { nombre: true } }, ubicacion: { select: { nombre: true } }, responsable: { select: { nombre: true } } },
    });
    if (a) return { tipo: "activo", activo: a };
  }
  if (u.permisos.includes("bodegas.ver")) {
    const p = await prisma.producto.findFirst({
      where: { OR: [{ codigo }, { codigosBarra: { some: { codigo: raw.trim() } } }] },
      select: { id: true, codigo: true, nombre: true, unidad: true },
    });
    if (p) return { tipo: "producto", producto: p };
  }
  return { tipo: "ninguno", codigo };
});
