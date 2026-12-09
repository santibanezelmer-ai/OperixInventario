import { ruta, cuerpo } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { guardarGarantia } from "@/lib/mantenciones";
import { schemaGarantia } from "@/lib/schemas-garantia";

export const POST = ruta(async (req) => {
  const u = await requerirApi("mantenciones.gestionar");
  const g = await guardarGarantia(null, await cuerpo(req, schemaGarantia), u);
  return { id: g.id, mensaje: "Garantía registrada" };
});
