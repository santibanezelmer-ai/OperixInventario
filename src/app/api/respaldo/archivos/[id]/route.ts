import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { ruta, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { auditar } from "@/lib/audit";
import { leerArchivo, reponerArchivo, tamanoArchivo } from "@/lib/storage";
import { tokenValido } from "@/lib/token";

/** Contenido de un adjunto para el respaldo programado. */
export const GET = ruta(async (req, ctx) => {
  if (!tokenValido(req, process.env.RESPALDO_TOKEN)) throw new AppError("No autorizado", 401);
  const a = await prisma.archivo.findUnique({ where: { id: await idParam(ctx) }, select: { rutaRelativa: true } });
  const tamano = a && (await tamanoArchivo(a.rutaRelativa));
  if (!tamano) throw new AppError("Archivo no encontrado", 404);
  return new Response(await leerArchivo(a.rutaRelativa, 0, tamano - 1), { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(tamano), "Cache-Control": "no-store" } });
});

/** Repone un adjunto perdido desde una copia. Sólo acepta el contenido exacto que registra la base y nunca reemplaza. */
export const PUT = ruta(async (req, ctx) => {
  if (!tokenValido(req, process.env.RESPALDO_TOKEN)) throw new AppError("No autorizado", 401);
  const a = await prisma.archivo.findUnique({ where: { id: await idParam(ctx) }, select: { id: true, rutaRelativa: true, sha256: true, tamano: true } });
  if (!a) throw new AppError("Archivo no encontrado", 404);
  if (Number(req.headers.get("content-length")) !== a.tamano) throw new AppError("El tamaño no corresponde al archivo registrado", 422);
  const buf = Buffer.from(await req.arrayBuffer());
  if (createHash("sha256").update(buf).digest("hex") !== a.sha256) throw new AppError("El contenido no corresponde al archivo registrado", 422);
  const repuesto = await reponerArchivo(a.rutaRelativa, buf);
  if (repuesto) await auditar(prisma, null, "RESTAURAR", "Archivo", a.id, "Adjunto repuesto desde un respaldo");
  return { repuesto };
});
