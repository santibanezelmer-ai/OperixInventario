import { z } from "zod";
import { ruta, cuerpo, zTextoOpt, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { accionPrestamo, type AccionPrestamo } from "@/lib/prestamos";

type Ctx = { params: Promise<{ id: string; accion: string }> };
const schema = z.object({ observacion: zTextoOpt(500).optional(), motivo: zTextoOpt(500).optional(), estadoDevolucion: z.enum(["BUENO", "REGULAR", "MALO"]).nullable().optional() });

export const POST = ruta<Ctx>(async (req, ctx) => {
  const u = await requerirApi("prestamos.ver");
  const { id, accion } = await ctx.params;
  if (!["aprobar", "rechazar", "entregar", "devolver", "anular"].includes(accion)) throw new AppError("Acción no válida", 404);
  const b = await cuerpo(req, schema);
  return accionPrestamo(await idParam(ctx), accion as AccionPrestamo, u, { observacion: b.observacion ?? b.motivo ?? null, estadoDevolucion: b.estadoDevolucion ?? null });
});
