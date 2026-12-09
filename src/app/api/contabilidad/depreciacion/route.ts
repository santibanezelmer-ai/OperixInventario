import { z } from "zod";
import { ruta, cuerpo } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { procesarDepreciacion } from "@/lib/contabilidad";

export const POST = ruta(async (req) => {
  const u = await requerirApi("contabilidad.procesar");
  const { anio, mes } = await cuerpo(req, z.object({ anio: z.coerce.number().int().min(1990).max(2200), mes: z.coerce.number().int().min(1).max(12) }));
  const p = await procesarDepreciacion(anio, mes, u);
  return { id: p.id, mensaje: `Depreciación procesada: ${p.totalActivos} bienes` };
});
