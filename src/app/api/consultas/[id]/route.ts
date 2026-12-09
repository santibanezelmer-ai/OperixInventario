import { z } from "zod";
import { ruta, cuerpo, idParam, zTextoOpt, zBool } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { responderConsulta } from "@/lib/solicitudes";

const schema = z.object({ mensaje: zTextoOpt(4000), cerrar: zBool });

export const POST = ruta(async (req, ctx) => {
  const u = await requerirApi("consultas.usar");
  const b = await cuerpo(req, schema);
  return responderConsulta(await idParam(ctx), b.mensaje, b.cerrar, u);
});
