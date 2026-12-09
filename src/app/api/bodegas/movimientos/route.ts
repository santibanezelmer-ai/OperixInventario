import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zId, zIdOpt, zFecha, zTextoOpt } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { registrarMovimientoBodega } from "@/lib/bodega";
import { parseFecha } from "@/lib/periodos";

const schema = z.object({
  tipo: z.enum(["ENTRADA", "SALIDA", "TRASPASO", "AJUSTE_POSITIVO", "AJUSTE_NEGATIVO"]),
  bodegaId: zId, bodegaDestinoId: zIdOpt, centroCostoDestinoId: zIdOpt, documentoId: zIdOpt, proveedorId: zIdOpt,
  fecha: zFecha, observacion: zTextoOpt(500),
  items: z.array(z.object({
    productoId: zId,
    cantidad: z.coerce.number().positive("Cantidad debe ser mayor a 0"),
    costoUnitario: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().min(0).nullable()),
  })).min(1, "Agregue al menos un producto").max(300),
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("bodegas.operar");
  const d = await cuerpo(req, schema);
  const b = await prisma.bodega.findUnique({ where: { id: d.bodegaId } });
  if (!b) throw new AppError("Bodega no encontrada", 404);
  verificarCentro(u, b.centroCostoId);
  if ((d.tipo === "AJUSTE_POSITIVO" || d.tipo === "AJUSTE_NEGATIVO") && !d.observacion) throw new AppError("Los ajustes de inventario requieren una justificación en la observación");
  const m = await prisma.$transaction((tx) => registrarMovimientoBodega(tx, { ...d, fecha: parseFecha(d.fecha) }, u), { timeout: 60_000 });
  return { id: m.id, mensaje: `Movimiento ${m.numero} registrado` };
});
