import { Prisma } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { crearActivo } from "./activos";
import { registrarMovimientoBodega } from "./bodega";
import { parametro } from "./parametros";
import { parseFecha } from "./periodos";
import { toNum } from "./format";
import type { DteLeido } from "./dte";
import type { UsuarioSesion } from "./auth";

const D = (n: number) => new Prisma.Decimal(n);
type TipoDoc = "FACTURA" | "FACTURA_EXENTA" | "GUIA_DESPACHO" | "ORDEN_COMPRA" | "BOLETA" | "RESOLUCION" | "DONACION" | "OTRO";

export interface DatosDocumento {
  tipo: TipoDoc; numero: string; fecha: string; proveedorId: number | null; ordenCompra: string | null;
  montoNeto: number; montoExento: number; iva: number; montoTotal: number; observacion: string | null;
  lineas: { descripcion: string; cantidad: number; precioUnitario: number; codigoItem?: string | null; unidad?: string | null; montoTotal?: number }[];
}

export async function crearDocumento(tx: Tx, d: DatosDocumento, u: UsuarioSesion, origenXml = false) {
  const doc = await tx.documentoAdquisicion.create({
    data: {
      tipo: d.tipo, numero: d.numero, fecha: parseFecha(d.fecha), proveedorId: d.proveedorId, ordenCompra: d.ordenCompra,
      montoNeto: D(d.montoNeto), montoExento: D(d.montoExento), iva: D(d.iva), montoTotal: D(d.montoTotal), observacion: d.observacion,
      origenXml, creadoPorId: u.id,
      lineas: { create: d.lineas.map((l, i) => ({ numeroLinea: i + 1, descripcion: l.descripcion, cantidad: D(l.cantidad), precioUnitario: D(l.precioUnitario), montoTotal: D(l.montoTotal ?? Math.round(l.cantidad * l.precioUnitario)), codigoItem: l.codigoItem ?? null, unidad: l.unidad ?? null })) },
    },
  });
  await auditar(tx, u, "CREAR", "DocumentoAdquisicion", doc.id, `Documento ${d.tipo} N° ${d.numero}${origenXml ? " importado desde XML" : ""} (${d.lineas.length} líneas)`);
  return doc;
}

/** Crea (si no existe) el proveedor del DTE y registra el documento. */
export async function registrarDte(tx: Tx, dte: DteLeido, u: UsuarioSesion) {
  let prov = await tx.proveedor.findUnique({ where: { rut: dte.emisor.rut } });
  if (!prov) {
    prov = await tx.proveedor.create({ data: { rut: dte.emisor.rut, razonSocial: dte.emisor.razonSocial.slice(0, 200), giro: dte.emisor.giro?.slice(0, 200), direccion: dte.emisor.direccion?.slice(0, 250), comuna: dte.emisor.comuna?.slice(0, 80) } });
    await auditar(tx, u, "CREAR", "proveedores", prov.id, `Proveedor ${prov.razonSocial} creado desde XML`);
  }
  const tipo = dte.tipo as TipoDoc;
  const dup = await tx.documentoAdquisicion.findUnique({ where: { tipo_numero_proveedorId: { tipo, numero: dte.folio, proveedorId: prov.id } } });
  if (dup) throw new AppError(`El documento ${tipo} N° ${dte.folio} de ${prov.razonSocial} ya fue registrado`, 409);
  return crearDocumento(tx, {
    tipo, numero: dte.folio, fecha: dte.fecha, proveedorId: prov.id, ordenCompra: dte.ordenCompra,
    montoNeto: dte.montoNeto, montoExento: dte.montoExento, iva: dte.iva, montoTotal: dte.montoTotal, observacion: null,
    lineas: dte.lineas,
  }, u, true);
}

/** Factor para incorporar el IVA no recuperable al costo unitario. */
async function factorIva(docId: number) {
  const d = await prisma.documentoAdquisicion.findUniqueOrThrow({ where: { id: docId } });
  const usarIva = (await parametro("activos.iva_es_costo")) !== "false";
  const neto = toNum(d.montoNeto);
  return usarIva && neto > 0 && toNum(d.iva) > 0 ? (neto + toNum(d.iva)) / neto : 1;
}

export async function incorporarActivos(docId: number, lineaId: number, datos: { clasificacionId: number; centroCostoId: number; ubicacionId: number | null; responsableId: number | null; vidaUtilMeses: number | null; descripcion: string | null; prestable: boolean }, u: UsuarioSesion) {
  const f = await factorIva(docId);
  return prisma.$transaction(async (tx) => {
    const l = await tx.documentoLinea.findUnique({ where: { id: lineaId }, include: { documento: true } });
    if (!l || l.documentoId !== docId) throw new AppError("Línea no encontrada", 404);
    if (l.procesada) throw new AppError("La línea ya fue incorporada");
    const cantidad = toNum(l.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) throw new AppError("Para incorporar como bienes la cantidad debe ser un entero entre 1 y 500");
    const valor = Math.round(toNum(l.precioUnitario) * f);
    const ids: number[] = [];
    for (let i = 0; i < cantidad; i++) {
      const a = await crearActivo(tx, {
        descripcion: datos.descripcion || l.descripcion.slice(0, 300), clasificacionId: datos.clasificacionId, proveedorId: l.documento.proveedorId,
        documentoId: docId, documentoLineaId: l.id, fechaAdquisicion: l.documento.fecha, valorAdquisicion: valor, vidaUtilMeses: datos.vidaUtilMeses,
        centroCostoId: datos.centroCostoId, ubicacionId: datos.ubicacionId, responsableId: datos.responsableId, prestable: datos.prestable,
      }, u, `documento ${l.documento.tipo} N° ${l.documento.numero}`);
      ids.push(a.id);
    }
    await tx.documentoLinea.update({ where: { id: l.id }, data: { procesada: true, destino: "ACTIVO" } });
    return ids;
  }, { timeout: 120_000 });
}

export async function incorporarProductos(docId: number, bodegaId: number, mapeo: { lineaId: number; productoId: number }[], u: UsuarioSesion) {
  const f = await factorIva(docId);
  return prisma.$transaction(async (tx) => {
    const doc = await tx.documentoAdquisicion.findUniqueOrThrow({ where: { id: docId }, include: { lineas: true } });
    const items = mapeo.map((m) => {
      const l = doc.lineas.find((x) => x.id === m.lineaId);
      if (!l) throw new AppError("Línea no encontrada");
      if (l.procesada) throw new AppError(`La línea ${l.numeroLinea} ya fue incorporada`);
      return { l, productoId: m.productoId };
    });
    const agrupado = new Map<number, { cantidad: number; total: number }>();
    for (const { l, productoId } of items) {
      const a = agrupado.get(productoId) ?? { cantidad: 0, total: 0 };
      a.cantidad += toNum(l.cantidad); a.total += toNum(l.cantidad) * toNum(l.precioUnitario) * f;
      agrupado.set(productoId, a);
    }
    const mov = await registrarMovimientoBodega(tx, {
      tipo: "ENTRADA", bodegaId, documentoId: docId, proveedorId: doc.proveedorId, fecha: doc.fecha, observacion: `Ingreso desde ${doc.tipo} N° ${doc.numero}`,
      items: [...agrupado.entries()].map(([productoId, a]) => ({ productoId, cantidad: a.cantidad, costoUnitario: a.total / a.cantidad })),
    }, u);
    await tx.documentoLinea.updateMany({ where: { id: { in: items.map((i) => i.l.id) } }, data: { procesada: true, destino: "PRODUCTO" } });
    return mov;
  }, { timeout: 60_000 });
}
