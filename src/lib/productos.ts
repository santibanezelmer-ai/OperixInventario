import type { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { cuerpo, zTexto, zTextoOpt, zId, zIdOpt, zBool, zMonto, zActivo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";

const schemaProducto = z.object({
  codigo: z.string().trim().min(1).max(40).transform((s) => s.toUpperCase()),
  nombre: zTexto(200), descripcion: zTextoOpt(500), familiaId: zId,
  unidad: z.string().trim().min(1).max(20).default("UN"), stockMinimo: zMonto.default(0), activo: zActivo,
  barras: z.array(z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(60).nullable())).max(3).default([]),
  barrasProveedor: z.array(zIdOpt).max(3).default([]),
});

async function validarBarras(tx: Prisma.TransactionClient, productoId: number | null, codigos: string[]) {
  if (codigos.length > 3) throw new AppError("Máximo tres códigos de barras por producto");
  if (new Set(codigos).size !== codigos.length) throw new AppError("Hay códigos de barras repetidos");
  const usados = await tx.productoCodigoBarra.findMany({ where: { codigo: { in: codigos }, ...(productoId ? { productoId: { not: productoId } } : {}) }, include: { producto: true } });
  if (usados.length) throw new AppError(`El código de barras ${usados[0].codigo} ya está asignado al producto ${usados[0].producto.codigo}`, 409);
}

export async function guardarProducto(req: NextRequest, id: number | null) {
  const u = await requerirApi("bodegas.gestionar");
  const d = await cuerpo(req, schemaProducto);
  const barras = d.barras.map((c, i) => ({ codigo: c, proveedorId: d.barrasProveedor[i] ?? null })).filter((b): b is { codigo: string; proveedorId: number | null } => !!b.codigo);
  return prisma.$transaction(async (tx) => {
    await validarBarras(tx, id, barras.map((b) => b.codigo));
    const data = { codigo: d.codigo, nombre: d.nombre, descripcion: d.descripcion, familiaId: d.familiaId, unidad: d.unidad.toUpperCase(), stockMinimo: new Prisma.Decimal(d.stockMinimo), activo: d.activo };
    const antes = id ? await tx.producto.findUnique({ where: { id }, include: { codigosBarra: true } }) : null;
    if (id && !antes) throw new AppError("Producto no encontrado", 404);
    const p = id ? await tx.producto.update({ where: { id }, data }) : await tx.producto.create({ data });
    await tx.productoCodigoBarra.deleteMany({ where: { productoId: p.id } });
    if (barras.length) await tx.productoCodigoBarra.createMany({ data: barras.map((b) => ({ ...b, productoId: p.id })) });
    await auditar(tx, u, id ? "ACTUALIZAR" : "CREAR", "Producto", p.id, `${id ? "Modificación" : "Creación"} de producto ${p.codigo} ${p.nombre}`, antes, { ...data, barras });
    return { id: p.id, mensaje: id ? "Producto actualizado" : "Producto creado" };
  });
}

