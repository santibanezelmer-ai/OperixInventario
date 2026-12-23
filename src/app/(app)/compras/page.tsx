import Link from "@/components/ui/enlace";
import { FileUp } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { etiqueta, fmtCLP, fmtFecha } from "@/lib/format";
import { NuevoDocumento } from "./nuevo-documento";

export const metadata = { title: "Compras y documentos" };
const PP = 25;

export default async function Compras({ searchParams }: { searchParams: Promise<{ q?: string; tipo?: string; pendientes?: string; pagina?: string }> }) {
  const u = await requerirPagina("compras.ver");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const where = {
    ...(sp.tipo ? { tipo: sp.tipo as "FACTURA" } : {}),
    ...(sp.q ? { OR: [{ numero: { contains: sp.q } }, { proveedor: { razonSocial: { contains: sp.q, mode: "insensitive" as const } } }, { proveedor: { rut: { contains: sp.q } } }, { ordenCompra: { contains: sp.q } }] } : {}),
    ...(sp.pendientes ? { lineas: { some: { procesada: false } } } : {}),
  };
  const [total, docs, proveedores] = await Promise.all([
    prisma.documentoAdquisicion.count({ where }),
    prisma.documentoAdquisicion.findMany({ where, orderBy: [{ fecha: "desc" }, { id: "desc" }], skip: (pagina - 1) * PP, take: PP, include: { proveedor: true, _count: { select: { lineas: true, activos: true } }, lineas: { select: { procesada: true } } } }),
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
  ]);
  return (
    <>
      <Encabezado titulo="Compras y documentos de adquisición" descripcion="Facturas, guías y órdenes de compra asociadas a bienes y productos" modulo="compras"
        acciones={tiene(u, "compras.gestionar") && <><Link href="/compras/importar-xml" className="btn-primario"><FileUp className="size-4" /> Importar XML</Link><NuevoDocumento proveedores={proveedores.map((p) => ({ value: p.id, label: `${p.razonSocial} (${p.rut})` }))} /></>} />
      <form className="card card-body mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} className="input w-72" placeholder="Folio, proveedor, RUT u orden de compra" />
        <select name="tipo" defaultValue={sp.tipo ?? ""} className="input w-48"><option value="">Todos los tipos</option>{["FACTURA", "FACTURA_EXENTA", "GUIA_DESPACHO", "ORDEN_COMPRA", "BOLETA", "RESOLUCION", "DONACION", "OTRO"].map((t) => <option key={t} value={t}>{etiqueta(t)}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pendientes" value="1" defaultChecked={!!sp.pendientes} className="size-4" /> Con líneas por incorporar</label>
        <button className="btn-secundario">Buscar</button>
      </form>
      <section className="card">
        {docs.length === 0 ? <Vacio texto="No hay documentos registrados" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Documento</th><th>Fecha</th><th>Proveedor</th><th>OC</th><th className="text-right">Total</th><th>Incorporación</th><th>Origen</th></tr></thead>
            <tbody>{docs.map((d) => {
              const pend = d.lineas.filter((l) => !l.procesada).length;
              return (
                <tr key={d.id}>
                  <td><Link className="link" href={`/compras/documentos/${d.id}`}>{etiqueta(d.tipo)} N° {d.numero}</Link></td>
                  <td>{fmtFecha(d.fecha)}</td><td className="text-sm">{d.proveedor?.razonSocial ?? "—"}<span className="block text-xs text-slate-500">{d.proveedor?.rut}</span></td>
                  <td className="text-xs">{d.ordenCompra ?? "—"}</td><td className="text-right tabular-nums">{fmtCLP(d.montoTotal)}</td>
                  <td>{d._count.lineas === 0 ? <span className="text-xs text-slate-500">Sin líneas</span> : pend ? <Badge color="ambar">{pend} de {d._count.lineas} pendientes</Badge> : <Badge color="verde">Completa</Badge>}</td>
                  <td>{d.origenXml ? <Badge color="azul">XML</Badge> : <Badge color="gris">Manual</Badge>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
