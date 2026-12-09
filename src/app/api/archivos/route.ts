import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro, type UsuarioSesion } from "@/lib/auth";
import { guardarArchivo, eliminarArchivoFisico } from "@/lib/storage";
import { auditar } from "@/lib/audit";
import type { Permiso } from "@/lib/permisos";

const ENTIDADES: Record<string, { campo: "activoId" | "documentoId" | "mantencionId" | "garantiaId" | "solicitudMovId" | "prestamoId"; permiso: Permiso[] }> = {
  activo: { campo: "activoId", permiso: ["activos.adjuntos"] },
  documento: { campo: "documentoId", permiso: ["compras.gestionar"] },
  mantencion: { campo: "mantencionId", permiso: ["mantenciones.gestionar"] },
  garantia: { campo: "garantiaId", permiso: ["mantenciones.gestionar"] },
  solicitudMov: { campo: "solicitudMovId", permiso: ["movimientos.solicitar", "bajas.solicitar", "movimientos.aprobar", "bajas.aprobar"] },
  prestamo: { campo: "prestamoId", permiso: ["prestamos.solicitar", "prestamos.gestionar"] },
};

/** Centros de costo involucrados en el registro (el usuario debe tener acceso a todos). */
async function centrosDe(entidad: string, id: number): Promise<number[]> {
  if (entidad === "solicitudMov") {
    const s = await prisma.solicitudMovimiento.findUnique({ where: { id }, select: { centroDestinoId: true, detalles: { select: { activo: { select: { centroCostoId: true } } } } } });
    return s ? [...new Set(s.detalles.map((d) => d.activo.centroCostoId))] : [];
  }
  if (entidad === "prestamo") {
    const p = await prisma.prestamo.findUnique({ where: { id }, select: { activo: { select: { centroCostoId: true } } } });
    return p ? [p.activo.centroCostoId] : [];
  }
  const c = await centroDe(entidad, id);
  return c == null ? [] : [c];
}

async function centroDe(entidad: string, id: number): Promise<number | null> {
  if (entidad === "activo") return (await prisma.activo.findUnique({ where: { id }, select: { centroCostoId: true } }))?.centroCostoId ?? null;
  if (entidad === "mantencion") return (await prisma.mantencion.findUnique({ where: { id }, select: { activo: { select: { centroCostoId: true } } } }))?.activo.centroCostoId ?? null;
  if (entidad === "garantia") return (await prisma.garantia.findUnique({ where: { id }, select: { activo: { select: { centroCostoId: true } } } }))?.activo.centroCostoId ?? null;
  return null;
}

async function existe(entidad: string, id: number) {
  const m = { activo: prisma.activo, documento: prisma.documentoAdquisicion, mantencion: prisma.mantencion, garantia: prisma.garantia, solicitudMov: prisma.solicitudMovimiento, prestamo: prisma.prestamo }[entidad] as unknown as { findUnique: (a: object) => Promise<unknown> };
  return !!(await m.findUnique({ where: { id }, select: { id: true } }));
}

async function validarEscritura(u: UsuarioSesion, entidad: string, id: number) {
  const def = ENTIDADES[entidad];
  if (!def) throw new AppError("Entidad de adjunto no válida");
  if (!def.permiso.some((p) => u.permisos.includes(p))) throw new AppError("No tiene permisos para adjuntar archivos aquí", 403);
  if (!(await existe(entidad, id))) throw new AppError("Registro no encontrado", 404);
  for (const c of await centrosDe(entidad, id)) verificarCentro(u, c);
  return def;
}

/** Subida de archivos (multipart/form-data): archivo, entidad, entidadId, descripcion. */
export const POST = ruta(async (req) => {
  const u = await requerirApi();
  const fd = await req.formData();
  const entidad = String(fd.get("entidad") || "");
  const entidadId = Number(fd.get("entidadId"));
  const def = await validarEscritura(u, entidad, entidadId);
  const archivos = fd.getAll("archivo").filter((f): f is File => f instanceof File);
  if (!archivos.length) throw new AppError("Seleccione al menos un archivo");
  const creados = [];
  for (const f of archivos) {
    const g = await guardarArchivo(f);
    try {
      const a = await prisma.archivo.create({
        data: { ...g, descripcion: String(fd.get("descripcion") || "").slice(0, 300) || null, [def.campo]: entidadId, subidoPorId: u.id },
      });
      await auditar(prisma, u, "ADJUNTAR", "Archivo", a.id, `Archivo «${a.nombreOriginal}» adjuntado a ${entidad} #${entidadId}`);
      creados.push(a.id);
    } catch (e) {
      await eliminarArchivoFisico(g.rutaRelativa);
      throw e;
    }
  }
  return { ok: true, ids: creados, mensaje: `${creados.length} archivo(s) subido(s)` };
});
