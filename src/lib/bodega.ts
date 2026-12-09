import { Prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { folio } from "./correlativos";
import { asegurarPeriodoAbierto } from "./periodos";
import { costoPromedio } from "./calculos";
import { toNum } from "./format";
import { auditar } from "./audit";
import type { UsuarioSesion } from "./auth";

const D = (n: number) => new Prisma.Decimal(n);
type TipoMov = "ENTRADA" | "SALIDA" | "TRASPASO" | "AJUSTE_POSITIVO" | "AJUSTE_NEGATIVO";

export interface ItemMovimiento { productoId: number; cantidad: number; costoUnitario?: number | null }
export interface DatosMovimiento {
  tipo: TipoMov;
  bodegaId: number;
  bodegaDestinoId?: number | null;
  centroCostoDestinoId?: number | null;
  documentoId?: number | null;
  proveedorId?: number | null;
  solicitudId?: number | null;
  fecha: Date;
  observacion?: string | null;
  items: ItemMovimiento[];
}

/** Bloquea (FOR UPDATE) y devuelve el stock de un producto en una bodega. */
async function stockBloqueado(tx: Tx, bodegaId: number, productoId: number) {
  await tx.$executeRaw`INSERT INTO stock_bodega (bodega_id, producto_id, cantidad, costo_promedio, updated_at)
    VALUES (${bodegaId}, ${productoId}, 0, 0, now()) ON CONFLICT (bodega_id, producto_id) DO NOTHING`;
  const r = await tx.$queryRaw<{ cantidad: Prisma.Decimal; costo_promedio: Prisma.Decimal }[]>`
    SELECT cantidad, costo_promedio FROM stock_bodega WHERE bodega_id = ${bodegaId} AND producto_id = ${productoId} FOR UPDATE`;
  return { cantidad: toNum(r[0].cantidad), costo: toNum(r[0].costo_promedio) };
}

async function aplicar(tx: Tx, movId: number, fecha: Date, tipo: TipoMov, bodegaId: number, productoId: number, entrada: number, salida: number, costoEntrada: number) {
  const s = await stockBloqueado(tx, bodegaId, productoId);
  let nuevoCosto = s.costo;
  let costoMov = s.costo;
  if (entrada > 0) {
    nuevoCosto = costoPromedio(s.cantidad, s.costo, entrada, costoEntrada);
    costoMov = costoEntrada;
  }
  const nuevaCant = s.cantidad + entrada - salida;
  if (nuevaCant < -1e-9) {
    const p = await tx.producto.findUnique({ where: { id: productoId }, select: { codigo: true, nombre: true } });
    throw new AppError(`Stock insuficiente de ${p?.codigo} ${p?.nombre}: disponible ${s.cantidad}, requerido ${salida}`, 409);
  }
  await tx.stockBodega.update({
    where: { bodegaId_productoId: { bodegaId, productoId } },
    data: { cantidad: D(nuevaCant), costoPromedio: D(nuevaCant > 0 ? nuevoCosto : entrada > 0 ? costoEntrada : s.costo) },
  });
  await tx.kardex.create({
    data: {
      bodegaId, productoId, movimientoId: movId, fecha, tipo, entrada: D(entrada), salida: D(salida),
      costoUnitario: D(costoMov), saldoCantidad: D(nuevaCant), saldoCostoProm: D(nuevoCosto), saldoValor: D(Math.round(nuevaCant * nuevoCosto)),
    },
  });
  return costoMov;
}

/** Registra un movimiento de bodega actualizando stock, costo promedio y kardex en una transacción. */
export async function registrarMovimientoBodega(tx: Tx, d: DatosMovimiento, u: UsuarioSesion) {
  if (!d.items.length) throw new AppError("Debe indicar al menos un producto");
  const ids = d.items.map((i) => i.productoId);
  if (new Set(ids).size !== ids.length) throw new AppError("Hay productos repetidos en el detalle");
  await asegurarPeriodoAbierto(tx, d.fecha);
  const bodega = await tx.bodega.findUnique({ where: { id: d.bodegaId } });
  if (!bodega?.activa) throw new AppError("Bodega no válida o inactiva");
  if (d.tipo === "TRASPASO") {
    if (!d.bodegaDestinoId || d.bodegaDestinoId === d.bodegaId) throw new AppError("Seleccione una bodega de destino distinta");
    const dest = await tx.bodega.findUnique({ where: { id: d.bodegaDestinoId } });
    if (!dest?.activa) throw new AppError("Bodega de destino no válida");
  }
  const esEntrada = d.tipo === "ENTRADA" || d.tipo === "AJUSTE_POSITIVO";
  if (d.tipo === "ENTRADA" && d.items.some((i) => i.costoUnitario == null)) throw new AppError("Indique el costo unitario de cada producto en las entradas");

  const prefijo = { ENTRADA: "ENT", SALIDA: "SAL", TRASPASO: "TRA", AJUSTE_POSITIVO: "AJP", AJUSTE_NEGATIVO: "AJN" }[d.tipo];
  const mov = await tx.movimientoBodega.create({
    data: {
      numero: await folio(tx, `BOD_${prefijo}`, prefijo), tipo: d.tipo, bodegaId: d.bodegaId,
      bodegaDestinoId: d.tipo === "TRASPASO" ? d.bodegaDestinoId : null,
      centroCostoDestinoId: d.tipo === "SALIDA" ? d.centroCostoDestinoId ?? null : null,
      documentoId: d.documentoId ?? null, proveedorId: d.proveedorId ?? null, solicitudId: d.solicitudId ?? null,
      fecha: d.fecha, observacion: d.observacion ?? null, usuarioId: u.id,
    },
  });
  let total = 0;
  for (const it of d.items) {
    if (!(it.cantidad > 0)) throw new AppError("Las cantidades deben ser mayores a cero");
    let costo: number;
    if (esEntrada) {
      const actual = it.costoUnitario ?? (await stockBloqueado(tx, d.bodegaId, it.productoId)).costo;
      costo = await aplicar(tx, mov.id, d.fecha, d.tipo, d.bodegaId, it.productoId, it.cantidad, 0, actual);
    } else {
      costo = await aplicar(tx, mov.id, d.fecha, d.tipo, d.bodegaId, it.productoId, 0, it.cantidad, 0);
      if (d.tipo === "TRASPASO") await aplicar(tx, mov.id, d.fecha, d.tipo, d.bodegaDestinoId!, it.productoId, it.cantidad, 0, costo);
    }
    const linea = Math.round(it.cantidad * costo);
    total += linea;
    await tx.movimientoBodegaDetalle.create({
      data: { movimientoId: mov.id, productoId: it.productoId, cantidad: D(it.cantidad), costoUnitario: D(costo), total: D(linea) },
    });
  }
  const final = await tx.movimientoBodega.update({ where: { id: mov.id }, data: { total: D(total) } });
  await auditar(tx, u, "CREAR", "MovimientoBodega", mov.id, `${d.tipo} ${mov.numero} en bodega ${bodega.codigo} (${d.items.length} productos, total ${total})`);
  return final;
}
