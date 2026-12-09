import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { prisma } from "@/lib/db";
import { ruta, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro, type UsuarioSesion } from "@/lib/auth";
import { rutaAbsoluta, eliminarArchivoFisico } from "@/lib/storage";
import { auditar } from "@/lib/audit";

async function cargarConAcceso(id: number, u: UsuarioSesion) {
  const a = await prisma.archivo.findUnique({
    where: { id },
    include: { activo: { select: { centroCostoId: true } }, mantencion: { select: { activo: { select: { centroCostoId: true } } } }, garantia: { select: { activo: { select: { centroCostoId: true } } } }, tutorial: { select: { id: true } },
      solicitudMov: { select: { solicitanteId: true, detalles: { select: { activo: { select: { centroCostoId: true } } } } } },
      prestamo: { select: { solicitadoPorId: true, activo: { select: { centroCostoId: true } } } } },
  });
  if (!a) throw new AppError("Archivo no encontrado", 404);
  const p = u.permisos;
  if (a.tutorial) return a; // videos tutoriales: cualquier usuario autenticado
  if (a.activoId) { if (!p.includes("activos.ver")) throw new AppError("Sin permiso", 403); verificarCentro(u, a.activo?.centroCostoId); }
  else if (a.documentoId) { if (!p.includes("compras.ver")) throw new AppError("Sin permiso", 403); }
  else if (a.mantencionId || a.garantiaId) { if (!p.includes("mantenciones.ver")) throw new AppError("Sin permiso", 403); verificarCentro(u, a.mantencion?.activo.centroCostoId ?? a.garantia?.activo.centroCostoId); }
  else if (a.solicitudMovId) {
    if (!p.includes("movimientos.ver")) throw new AppError("Sin permiso", 403);
    for (const d of a.solicitudMov?.detalles ?? []) verificarCentro(u, d.activo.centroCostoId);
  } else if (a.prestamoId) { if (!p.includes("prestamos.ver")) throw new AppError("Sin permiso", 403); verificarCentro(u, a.prestamo?.activo.centroCostoId); }
  else if (!p.includes("admin.tutoriales")) throw new AppError("Sin permiso", 403);
  return a;
}

/** Descarga/visualización protegida con soporte de rangos (reproducción de video). */
export const GET = ruta(async (req, ctx) => {
  const u = await requerirApi();
  const a = await cargarConAcceso(await idParam(ctx), u);
  const abs = rutaAbsoluta(a.rutaRelativa);
  const st = await stat(abs).catch(() => null);
  if (!st) throw new AppError("El archivo físico no está disponible", 404);
  const inline = /^(image|video)\//.test(a.mime) || a.mime === "application/pdf";
  const headers: Record<string, string> = {
    "Content-Type": a.mime,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.nombreOriginal)}`,
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "Accept-Ranges": "bytes",
  };
  const rango = req.headers.get("range");
  if (rango) {
    const m = /bytes=(\d*)-(\d*)/.exec(rango);
    let inicio = m?.[1] ? Number(m[1]) : 0;
    let fin = m?.[2] ? Number(m[2]) : st.size - 1;
    if (!m?.[1] && m?.[2]) { inicio = st.size - Number(m[2]); fin = st.size - 1; }
    if (inicio >= st.size || fin >= st.size || inicio > fin) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${st.size}` } });
    const stream = Readable.toWeb(createReadStream(abs, { start: inicio, end: fin })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${inicio}-${fin}/${st.size}`, "Content-Length": String(fin - inicio + 1) } });
  }
  const stream = Readable.toWeb(createReadStream(abs)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(st.size) } });
});

export const DELETE = ruta(async (_req, ctx) => {
  const u = await requerirApi();
  const a = await cargarConAcceso(await idParam(ctx), u);
  const puede =
    (a.activoId && u.permisos.includes("activos.adjuntos")) ||
    (a.documentoId && u.permisos.includes("compras.gestionar")) ||
    ((a.mantencionId || a.garantiaId) && u.permisos.includes("mantenciones.gestionar")) ||
    (a.tutorial && u.permisos.includes("admin.tutoriales")) ||
    (a.solicitudMovId && (u.permisos.includes("bajas.aprobar") || u.permisos.includes("movimientos.aprobar") || (a.solicitudMov?.solicitanteId === u.id && a.subidoPorId === u.id))) ||
    (a.prestamoId && (u.permisos.includes("prestamos.gestionar") || a.subidoPorId === u.id));
  if (!puede) throw new AppError("No tiene permisos para eliminar este archivo", 403);
  if (a.tutorial) await prisma.tutorial.delete({ where: { id: a.tutorial.id } });
  await prisma.archivo.delete({ where: { id: a.id } });
  await eliminarArchivoFisico(a.rutaRelativa);
  await auditar(prisma, u, "ELIMINAR", "Archivo", a.id, `Archivo «${a.nombreOriginal}» eliminado`, a);
  return { ok: true, mensaje: "Archivo eliminado" };
});
