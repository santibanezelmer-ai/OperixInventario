import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { guardarArchivo, eliminarArchivoFisico } from "@/lib/storage";

/** Alta de tutorial (multipart): modulo, titulo, descripcion, url (enlace) o archivo de video. */
export const POST = ruta(async (req) => {
  const u = await requerirApi("admin.tutoriales");
  const fd = await req.formData();
  const s = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
  const modulo = s("modulo", 40), titulo = s("titulo", 200), descripcion = s("descripcion", 600) || null, url = s("url", 500) || null;
  const orden = Number(fd.get("orden")) || 0;
  if (!/^[a-z]+$/.test(modulo) || !titulo) throw new AppError("Indique el módulo y el título");
  if (url && !/^https?:\/\//i.test(url)) throw new AppError("El enlace debe comenzar con http:// o https://");
  const file = fd.get("archivo");
  const tieneArchivo = file instanceof File && file.size > 0;
  if (!url && !tieneArchivo) throw new AppError("Suba un video o indique un enlace");
  let archivoId: number | null = null;
  if (tieneArchivo) {
    const g = await guardarArchivo(file);
    if (g.categoria !== "VIDEO") { await eliminarArchivoFisico(g.rutaRelativa); throw new AppError("El archivo debe ser un video (mp4, webm o mov)"); }
    try { archivoId = (await prisma.archivo.create({ data: { ...g, descripcion: `Tutorial: ${titulo}`, subidoPorId: u.id } })).id; }
    catch (e) { await eliminarArchivoFisico(g.rutaRelativa); throw e; }
  }
  const t = await prisma.tutorial.create({ data: { modulo, titulo, descripcion, url, archivoId, orden } });
  await auditar(prisma, u, "CREAR", "Tutorial", t.id, `Tutorial «${titulo}» (${modulo})`);
  return { id: t.id, mensaje: "Tutorial publicado" };
});
