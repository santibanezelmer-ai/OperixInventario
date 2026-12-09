import { z } from "zod";
import { ruta, cuerpo, zId, zIdOpt, zTexto } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { crearSolicitud } from "@/lib/movimientos";

const schema = z.object({
  tipo: z.enum(["TRASLADO", "CAMBIO_RESPONSABLE", "BAJA"]),
  activoIds: z.array(zId).min(1, "Seleccione al menos un bien").max(500),
  centroDestinoId: zIdOpt, ubicacionDestinoId: zIdOpt, responsableDestinoId: zIdOpt,
  destinoFinal: z.preprocess((v) => (v === "" ? null : v), z.enum(["DONACION", "REMATE", "RECICLAJE", "DESTRUCCION"]).nullable().optional()),
  motivo: zTexto(1000),
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("movimientos.solicitar", "bajas.solicitar");
  const s = await crearSolicitud(await cuerpo(req, schema), u);
  return { id: s.id, mensaje: `Solicitud ${s.numero} registrada y enviada a aprobación` };
});
