import { z } from "zod";
import { ruta, cuerpo, zTextoOpt, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { resolverSolicitud } from "@/lib/movimientos";

type Ctx = { params: Promise<{ id: string; accion: string }> };
const schema = z.object({ observacion: zTextoOpt(1000).optional(), motivo: zTextoOpt(1000).optional(), resolucionNumero: zTextoOpt(60).optional() });

export const POST = ruta<Ctx>(async (req, ctx) => {
  const u = await requerirApi();
  const { id, accion } = await ctx.params;
  if (!["aprobar", "rechazar", "anular"].includes(accion)) throw new AppError("Acción no válida", 404);
  const b = await cuerpo(req, schema);
  return resolverSolicitud(await idParam(ctx), accion as "aprobar", u, b.observacion ?? b.motivo ?? null, b.resolucionNumero ?? null);
});
