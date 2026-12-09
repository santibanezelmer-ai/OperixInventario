import { z } from "zod";
import { ruta, cuerpo, zId, zTexto } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { solicitarPrestamo } from "@/lib/prestamos";

const fechaHora = z.string().refine((s) => !Number.isNaN(new Date(s).getTime()), "Fecha y hora inválida").transform((s) => new Date(s));
const schema = z.object({ activoId: zId, responsableId: zId, motivo: zTexto(1000), fechaRetiro: fechaHora, fechaDevolucionPrevista: fechaHora });

export const POST = ruta(async (req) => {
  const u = await requerirApi("prestamos.solicitar");
  const p = await solicitarPrestamo(await cuerpo(req, schema), u);
  return { id: p.id, mensaje: `Solicitud ${p.numero} registrada` };
});
