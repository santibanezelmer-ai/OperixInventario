import { z } from "zod";
import { ruta, cuerpo } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { procesarCorreccion } from "@/lib/contabilidad";

export const POST = ruta(async (req) => {
  const u = await requerirApi("contabilidad.procesar");
  const { anio } = await cuerpo(req, z.object({ anio: z.coerce.number().int().min(1990).max(2200) }));
  const p = await procesarCorreccion(anio, u);
  return { id: p.id, mensaje: `Corrección monetaria ${anio} procesada: ${p.totalActivos} bienes` };
});
