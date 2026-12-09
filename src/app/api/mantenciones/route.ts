import { z } from "zod";
import { ruta, cuerpo, zId, zIdOpt, zTexto, zFecha, zBool } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { parseFecha } from "@/lib/periodos";
import { crearMantencion } from "@/lib/mantenciones";

const schema = z.object({
  activoId: zId, tipo: z.enum(["PREVENTIVA", "CORRECTIVA"]), fechaProgramada: zFecha.transform(parseFecha), proveedorId: zIdOpt,
  descripcion: zTexto(1000), enGarantia: zBool,
  periodicidadMeses: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(1).max(120).nullable()),
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("mantenciones.gestionar");
  const m = await crearMantencion(await cuerpo(req, schema), u);
  return { id: m.id, mensaje: `Mantención ${m.numero} registrada` };
});
