import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { MovimientoBodegaForm } from "./form";
import { etiqueta, toNum } from "@/lib/format";

export const metadata = { title: "Movimiento de bodega" };

export default async function Nuevo({ searchParams }: { searchParams: Promise<{ documento?: string }> }) {
  const u = await requerirPagina("bodegas.operar");
  const sp = await searchParams;
  const [bodegas, todas, centros, proveedores, documentos, productos] = await Promise.all([
    prisma.bodega.findMany({ where: { activa: true, ...(u.centros ? { centroCostoId: { in: u.centros } } : {}) }, orderBy: { codigo: "asc" } }),
    prisma.bodega.findMany({ where: { activa: true }, orderBy: { codigo: "asc" } }),
    prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }),
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
    prisma.documentoAdquisicion.findMany({ orderBy: { fecha: "desc" }, take: 300, include: { proveedor: true } }),
    prisma.producto.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, include: { codigosBarra: true } }),
  ]);
  // Precarga desde un documento de compra (líneas destinadas a productos)
  let inicial: { tipo: string; documentoId: number; proveedorId?: number } | undefined;
  if (sp.documento) {
    const d = documentos.find((x) => x.id === Number(sp.documento));
    if (d) inicial = { tipo: "ENTRADA", documentoId: d.id, proveedorId: d.proveedorId ?? undefined };
  }
  return (
    <>
      <Encabezado titulo="Registrar movimiento de bodega" migas={<Link className="link" href="/bodegas/movimientos">Movimientos de bodega</Link>} modulo="bodegas" />
      {bodegas.length === 0 ? <p className="card card-body text-sm text-amber-800">No tiene bodegas disponibles. Cree una en Bodegas › Bodegas.</p> : (
        <MovimientoBodegaForm inicial={inicial}
          bodegas={bodegas.map((b) => ({ value: b.id, label: `${b.codigo} — ${b.nombre}` }))} todasBodegas={todas.map((b) => ({ value: b.id, label: `${b.codigo} — ${b.nombre}` }))}
          centros={centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }))} proveedores={proveedores.map((p) => ({ value: p.id, label: p.razonSocial }))}
          documentos={documentos.map((d) => ({ value: d.id, label: `${etiqueta(d.tipo)} N° ${d.numero} — ${d.proveedor?.razonSocial ?? ""} (${toNum(d.montoTotal).toLocaleString("es-CL")})` }))}
          productos={productos.map((p) => ({ id: p.id, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad, barras: p.codigosBarra.map((c) => c.codigo) }))} />
      )}
    </>
  );
}
