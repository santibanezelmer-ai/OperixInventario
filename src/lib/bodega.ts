import { Prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { folio } from "./correlativos";
import { asegurarPeriodoAbierto } from "./periodos";
import { costoPromedio } from "./calculos";
import { toNum } from "./format";
import { auditar } from "./audit";
import { insertarLote, porLotes } from "./lotes";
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

/** Bloquea (FOR UPDATE) y devuelve el stock de los productos en una bodega. Siempre en el mismo orden, para no trabarse con otro movimiento. */
async function stockBloqueado(tx: Tx, bodegaId: number, ids: number[]) {
  const orden = [...ids].sort((a, b) => a - b);
  await tx.$executeRaw`INSERT INTO stock_bodega (bodega_id, producto_id, cantidad, costo_promedio, updated_at)
    SELECT ${bodegaId}, p, 0, 0, now() FROM unnest(${orden}::int[]) p ORDER BY p ON CONFLICT (bodega_id, producto_id) DO NOTHING`;
  const r = await tx.$queryRaw<{ producto_id: number; cantidad: Prisma.Decimal; costo_promedio: Prisma.Decimal }[]>`
    SELECT producto_id, cantidad, costo_promedio FROM stock_bodega WHERE bodega_id = ${bodegaId} AND producto_id = ANY(${orden}::int[]) ORDER BY producto_id FOR UPDATE`;
  return new Map(r.map((s) => [s.producto_id, { cantidad: toNum(s.cantidad), costo: toNum(s.costo_promedio) }]));
}

/** Línea de un movimiento. `costoEntrada` null: se valoriza al costo promedio vigente. */
interface Linea { productoId: number; entrada: number; salida: number; costoEntrada: number | null }

/** Aplica las líneas al stock y al kardex de una bodega. Devuelve el costo unitario de cada una. Sin productos repetidos. */
async function aplicar(tx: Tx, movId: number, fecha: Date, tipo: TipoMov, bodegaId: number, lineas: Linea[]): Promise<number[]> {
  const costos: number[] = [];
  await porLotes(lineas, async (lote) => {
    const stock = await stockBloqueado(tx, bodegaId, lote.map((l) => l.productoId));
    const nuevos: { productoId: number; cantidad: string; costo: string }[] = [];
    const kardex: Prisma.KardexCreateManyInput[] = [];
    for (const { productoId, entrada, salida, costoEntrada } of lote) {
      const s = stock.get(productoId)!;
      const costoIn = costoEntrada ?? s.costo;
      const nuevoCosto = entrada > 0 ? costoPromedio(s.cantidad, s.costo, entrada, costoIn) : s.costo;
      const costoMov = entrada > 0 ? costoIn : s.costo;
      const nuevaCant = s.cantidad + entrada - salida;
      if (nuevaCant < -1e-9) {
        const p = await tx.producto.findUnique({ where: { id: productoId }, select: { codigo: true, nombre: true } });
        throw new AppError(`Stock insuficiente de ${p?.codigo} ${p?.nombre}: disponible ${s.cantidad}, requerido ${salida}`, 409);
      }
      nuevos.push({ productoId, cantidad: D(nuevaCant).toFixed(), costo: D(nuevaCant > 0 ? nuevoCosto : entrada > 0 ? costoIn : s.costo).toFixed() });
      kardex.push({
        bodegaId, productoId, movimientoId: movId, fecha, tipo, entrada: D(entrada), salida: D(salida),
        costoUnitario: D(costoMov), saldoCantidad: D(nuevaCant), saldoCostoProm: D(nuevoCosto), saldoValor: D(Math.round(nuevaCant * nuevoCosto)),
      });
      costos.push(costoMov);
    }
    await tx.$executeRaw`UPDATE stock_bodega s SET cantidad = v.cantidad, costo_promedio = v.costo, updated_at = now() AT TIME ZONE 'UTC'
      FROM unnest(${nuevos.map((n) => n.productoId)}::int[], ${nuevos.map((n) => n.cantidad)}::numeric[], ${nuevos.map((n) => n.costo)}::numeric[]) AS v(producto_id, cantidad, costo)
      WHERE s.bodega_id = ${bodegaId} AND s.producto_id = v.producto_id`;
    await insertarLote(tx, "kardex", kardex);
  });
  return costos;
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
  if (d.items.some((i) => !(i.cantidad > 0))) throw new AppError("Las cantidades deben ser mayores a cero");
  const costos = await aplicar(tx, mov.id, d.fecha, d.tipo, d.bodegaId, d.items.map((i) => ({
    productoId: i.productoId, entrada: esEntrada ? i.cantidad : 0, salida: esEntrada ? 0 : i.cantidad, costoEntrada: i.costoUnitario ?? null,
  })));
  if (d.tipo === "TRASPASO")
    await aplicar(tx, mov.id, d.fecha, d.tipo, d.bodegaDestinoId!, d.items.map((i, k) => ({ productoId: i.productoId, entrada: i.cantidad, salida: 0, costoEntrada: costos[k] })));
  const totales = d.items.map((i, k) => Math.round(i.cantidad * costos[k]));
  const total = totales.reduce((s, t) => s + t, 0);
  await porLotes(d.items.map((i, k) => ({ movimientoId: mov.id, productoId: i.productoId, cantidad: D(i.cantidad), costoUnitario: D(costos[k]), total: D(totales[k]) })),
    (l) => insertarLote(tx, "movimientos_bodega_detalle", l));
  const final = await tx.movimientoBodega.update({ where: { id: mov.id }, data: { total: D(total) } });
  await auditar(tx, u, "CREAR", "MovimientoBodega", mov.id, `${d.tipo} ${mov.numero} en bodega ${bodega.codigo} (${d.items.length} productos, total ${total})`);
  return final;
}
