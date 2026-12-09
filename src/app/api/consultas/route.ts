import { z } from "zod";
import { ruta, cuerpo, zIdOpt, zTexto } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { crearConsulta } from "@/lib/solicitudes";

const schema = z.object({
  tipo: z.enum(["CONSULTA_INVENTARIO", "COMUNICACION_CENTROS"]), asunto: zTexto(200), mensaje: zTexto(4000),
  centroOrigenId: zIdOpt, centroDestinoId: zIdOpt, activoId: zIdOpt, solicitudMovId: zIdOpt,
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("consultas.usar");
  const c = await crearConsulta(await cuerpo(req, schema), u);
  return { id: c.id, mensaje: `Consulta ${c.numero} enviada` };
});
