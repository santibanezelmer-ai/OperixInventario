import { prisma } from "@/lib/db";
import { ruta, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { leerArchivo, tamanoArchivo } from "@/lib/storage";
import { tokenValido } from "@/lib/token";

/** Contenido de un adjunto para el respaldo programado. */
export const GET = ruta(async (req, ctx) => {
  if (!tokenValido(req, process.env.RESPALDO_TOKEN)) throw new AppError("No autorizado", 401);
  const a = await prisma.archivo.findUnique({ where: { id: await idParam(ctx) }, select: { rutaRelativa: true } });
  const tamano = a && (await tamanoArchivo(a.rutaRelativa));
  if (!tamano) throw new AppError("Archivo no encontrado", 404);
  return new Response(await leerArchivo(a.rutaRelativa, 0, tamano - 1), { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(tamano), "Cache-Control": "no-store" } });
});
