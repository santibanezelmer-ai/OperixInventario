import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { auditar } from "@/lib/audit";
import { tokenValido } from "@/lib/token";

/** Lista los adjuntos posteriores a `desde` para el respaldo programado: `Authorization: Bearer <RESPALDO_TOKEN>`. */
export const GET = ruta(async (req) => {
  if (!tokenValido(req, process.env.RESPALDO_TOKEN)) throw new AppError("No autorizado", 401);
  const desde = Number(req.nextUrl.searchParams.get("desde") ?? 0);
  if (!Number.isInteger(desde) || desde < 0) throw new AppError("Parámetro inválido");
  const archivos = await prisma.archivo.findMany({
    // Los recién subidos quedan para la próxima vez: así no se salta ninguno que aún se esté registrando.
    where: { id: { gt: desde }, createdAt: { lt: new Date(Date.now() - 5 * 60_000) } },
    orderBy: { id: "asc" }, take: 200, select: { id: true, rutaRelativa: true, sha256: true, tamano: true },
  });
  if (archivos.length) await auditar(prisma, null, "RESPALDO", "Archivo", null, `Respaldo programado: ${archivos.length} archivo(s) desde el #${archivos[0].id}`);
  return { archivos };
});
