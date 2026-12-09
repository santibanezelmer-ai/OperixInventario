import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { fmtNum, toNum } from "@/lib/format";
import { ProductoModal } from "./producto-form";

export const metadata = { title: "Productos fungibles" };
const PP = 30;

export default async function Productos({ searchParams }: { searchParams: Promise<{ q?: string; familia?: string; pagina?: string }> }) {
  const u = await requerirPagina("bodegas.ver");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const where = {
    ...(sp.familia ? { familiaId: Number(sp.familia) } : {}),
    ...(sp.q ? { OR: [{ codigo: { contains: sp.q, mode: "insensitive" as const } }, { nombre: { contains: sp.q, mode: "insensitive" as const } }, { codigosBarra: { some: { codigo: sp.q } } }] } : {}),
  };
  const [total, productos, familias, proveedores, stock] = await Promise.all([
    prisma.producto.count({ where }),
    prisma.producto.findMany({ where, orderBy: { nombre: "asc" }, skip: (pagina - 1) * PP, take: PP, include: { familia: true, codigosBarra: { include: { proveedor: true } } } }),
    prisma.familiaProducto.findMany({ where: { activa: true }, orderBy: { codigo: "asc" } }),
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
    prisma.stockBodega.groupBy({ by: ["productoId"], _sum: { cantidad: true } }),
  ]);
  const st = new Map(stock.map((s) => [s.productoId, toNum(s._sum.cantidad)]));
  const fam = familias.map((f) => ({ value: f.id, label: `${f.codigo} — ${f.nombre}` }));
  const prov = proveedores.map((p) => ({ value: p.id, label: p.razonSocial }));
  const editable = tiene(u, "bodegas.gestionar");
  return (
    <>
      <Encabezado titulo="Productos fungibles" descripcion="Catálogo de productos de bodega con hasta tres códigos de barras de proveedor" modulo="bodegas"
        acciones={editable && (familias.length ? <ProductoModal familias={fam} proveedores={prov} /> : <span className="text-sm text-amber-700">Cree primero una familia de productos (Bodegas › Familias)</span>)} />
      <form className="card card-body mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} className="input w-72" placeholder="Código, nombre o código de barras" />
        <select name="familia" defaultValue={sp.familia ?? ""} className="input w-56"><option value="">Todas las familias</option>{familias.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}</select>
        <button className="btn-secundario">Buscar</button>
      </form>
      <section className="card">
        {productos.length === 0 ? <Vacio texto="No hay productos" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Código</th><th>Nombre</th><th>Familia</th><th>Unidad</th><th>Códigos de barras</th><th className="text-right">Stock total</th><th className="text-right">Mínimo</th><th>Estado</th>{editable && <th />}</tr></thead>
            <tbody>{productos.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-xs">{p.codigo}</td><td className="font-medium">{p.nombre}</td><td className="text-xs">{p.familia.nombre}</td><td>{p.unidad}</td>
                <td className="text-xs">{p.codigosBarra.map((c) => <p key={c.id}><span className="font-mono">{c.codigo}</span>{c.proveedor && <span className="text-slate-500"> · {c.proveedor.razonSocial}</span>}</p>)}</td>
                <td className="text-right tabular-nums">{fmtNum(st.get(p.id) ?? 0)}</td><td className="text-right tabular-nums">{fmtNum(p.stockMinimo)}</td>
                <td>{p.activo ? <Badge color="verde">Activo</Badge> : <Badge color="gris">Inactivo</Badge>}</td>
                {editable && <td className="text-right"><ProductoModal familias={fam} proveedores={prov} producto={{ id: p.id, codigo: p.codigo, nombre: p.nombre, descripcion: p.descripcion, familiaId: p.familiaId, unidad: p.unidad, stockMinimo: toNum(p.stockMinimo), activo: p.activo, barras: p.codigosBarra.map((c) => ({ codigo: c.codigo, proveedorId: c.proveedorId })) }} /></td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
