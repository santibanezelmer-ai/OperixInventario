import { z } from "zod";
import { ruta, cuerpo, zId, zTextoOpt, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { accionSolicitudProducto, type AccionSolicitud } from "@/lib/solicitudes";

type Ctx = { params: Promise<{ id: string; accion: string }> };
const schema = z.object({
  respuesta: zTextoOpt(1000).optional(), motivo: zTextoOpt(1000).optional(),
  entregas: z.array(z.object({ detalleId: zId, cantidad: z.coerce.number().min(0).max(1e10) })).optional(),
});

export const POST = ruta<Ctx>(async (req, ctx) => {
  const u = await requerirApi("solicitudes.ver");
  const { id, accion } = await ctx.params;
  if (!["aprobar", "rechazar", "anular", "despachar"].includes(accion)) throw new AppError("Acción no válida", 404);
  const b = await cuerpo(req, schema);
  return accionSolicitudProducto(await idParam(ctx), accion as AccionSolicitud, u, { respuesta: b.respuesta ?? b.motivo ?? null, entregas: b.entregas });
});
