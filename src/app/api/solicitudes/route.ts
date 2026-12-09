import { z } from "zod";
import { ruta, cuerpo, zId, zTextoOpt, zCantidad } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { crearSolicitudProducto } from "@/lib/solicitudes";

const schema = z.object({
  centroCostoId: zId, bodegaId: zId, observacion: zTextoOpt(1000),
  items: z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => x && (x as { productoId?: unknown }).productoId) : v), z.array(z.object({ productoId: zId, cantidad: zCantidad })).min(1, "Agregue al menos un producto")),
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("solicitudes.crear");
  const s = await crearSolicitudProducto(await cuerpo(req, schema), u);
  return { id: s.id, mensaje: `Solicitud ${s.numero} enviada` };
});
