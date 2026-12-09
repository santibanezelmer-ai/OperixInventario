import { z } from "zod";
import { ruta, cuerpo, zTextoOpt, zMonto, zFechaOpt, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { parseFecha } from "@/lib/periodos";
import { accionMantencion, type AccionMantencion } from "@/lib/mantenciones";

type Ctx = { params: Promise<{ id: string; accion: string }> };
const schema = z.object({
  diagnostico: zTextoOpt(1000).optional(), solucion: zTextoOpt(1000).optional(), costo: zMonto.optional(),
  observacion: zTextoOpt(1000).optional(), motivo: zTextoOpt(1000).optional(), proximaFecha: zFechaOpt.optional(),
});

export const POST = ruta<Ctx>(async (req, ctx) => {
  const u = await requerirApi("mantenciones.gestionar");
  const { id, accion } = await ctx.params;
  if (!["iniciar", "completar", "anular"].includes(accion)) throw new AppError("Acción no válida", 404);
  const b = await cuerpo(req, schema);
  return accionMantencion(await idParam(ctx), accion as AccionMantencion, u, { ...b, observacion: b.observacion ?? b.motivo ?? null, proximaFecha: b.proximaFecha ? parseFecha(b.proximaFecha) : null });
});
