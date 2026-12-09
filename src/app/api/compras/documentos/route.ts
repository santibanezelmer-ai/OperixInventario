import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zTexto, zTextoOpt, zIdOpt, zFecha, zMonto } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { crearDocumento } from "@/lib/compras";

const schema = z.object({
  tipo: z.enum(["FACTURA", "FACTURA_EXENTA", "GUIA_DESPACHO", "ORDEN_COMPRA", "BOLETA", "RESOLUCION", "DONACION", "OTRO"]),
  numero: zTexto(40), fecha: zFecha, proveedorId: zIdOpt, ordenCompra: zTextoOpt(60),
  montoNeto: zMonto.default(0), montoExento: zMonto.default(0), iva: zMonto.default(0), montoTotal: zMonto.default(0), observacion: zTextoOpt(500),
  lineas: z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((l) => l && String(l.descripcion ?? "").trim()) : v),
    z.array(z.object({ descripcion: zTexto(500), cantidad: z.coerce.number().positive("Cantidad inválida"), precioUnitario: zMonto })).max(500),
  ).default([]),
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("compras.gestionar");
  const d = await cuerpo(req, schema);
  const doc = await prisma.$transaction((tx) => crearDocumento(tx, d, u));
  return { id: doc.id, mensaje: "Documento registrado" };
});
