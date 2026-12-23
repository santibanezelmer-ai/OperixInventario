import Link from "@/components/ui/enlace";
import { prisma, Prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Kpi, Vacio } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { MaestroVista } from "@/components/maestros/maestro-vista";
import { ModalForm } from "@/components/ui/formularios";
import { Campo } from "@/components/ui/campos";
import { fmtCLP, fmtNum } from "@/lib/format";

export const metadata = { title: "Bodegas y stock" };

export default async function Bodegas({ searchParams }: { searchParams: Promise<{ vista?: string; bodega?: string; critico?: string; q?: string }> }) {
  const u = await requerirPagina("bodegas.ver");
  const sp = await searchParams;
  const vista = sp.vista ?? "stock";
  const bodegas = await prisma.bodega.findMany({ where: { activa: true, ...(u.centros ? { centroCostoId: { in: u.centros } } : {}) }, orderBy: { codigo: "asc" } });
  let contenido: React.ReactNode;

  if (vista === "bodegas") contenido = <MaestroVista entidad="bodegas" usuario={u} q={sp.q} ocultos={{ vista }} />;
  else if (vista === "familias") contenido = <MaestroVista entidad="familias" usuario={u} q={sp.q} ocultos={{ vista }} />;
  else {
    const ids = sp.bodega ? [Number(sp.bodega)] : bodegas.map((b) => b.id);
    const filas = ids.length ? await prisma.$queryRaw<{ bodega_id: number; bodega: string; producto_id: number; codigo: string; nombre: string; unidad: string; familia: string; cantidad: number; costo: number; minimo: number; minimo_bodega: number | null }[]>`
      SELECT s.bodega_id, b.nombre AS bodega, p.id AS producto_id, p.codigo, p.nombre, p.unidad, f.nombre AS familia,
             s.cantidad::float AS cantidad, s.costo_promedio::float AS costo, COALESCE(s.stock_minimo, p.stock_minimo)::float AS minimo, s.stock_minimo::float AS minimo_bodega
      FROM stock_bodega s JOIN productos p ON p.id = s.producto_id JOIN bodegas b ON b.id = s.bodega_id JOIN familias_producto f ON f.id = p.familia_id
      WHERE s.bodega_id = ANY(${ids}) AND p.activo
        ${sp.critico ? Prisma.sql`AND COALESCE(s.stock_minimo, p.stock_minimo) > 0 AND s.cantidad <= COALESCE(s.stock_minimo, p.stock_minimo)` : Prisma.empty}
        ${sp.q ? Prisma.sql`AND (p.codigo ILIKE ${"%" + sp.q + "%"} OR p.nombre ILIKE ${"%" + sp.q + "%"})` : Prisma.empty}
      ORDER BY b.nombre, p.nombre LIMIT 2000` : [];
    const valor = filas.reduce((s, f) => s + f.cantidad * f.costo, 0);
    const criticos = filas.filter((f) => f.minimo > 0 && f.cantidad <= f.minimo).length;
    contenido = (
      <>
        <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi titulo="Bodegas activas" valor={bodegas.length} />
          <Kpi titulo="Productos con registro" valor={filas.length} />
          <Kpi titulo="Valorización de existencias" valor={fmtCLP(valor)} tono="verde" detalle="Costo promedio ponderado" />
          <Kpi titulo="Stock crítico" valor={criticos} tono={criticos ? "ambar" : "verde"} href="/bodegas?critico=1" />
        </div>
        <form className="card card-body mb-4 flex flex-wrap gap-2">
          <select name="bodega" defaultValue={sp.bodega ?? ""} className="input w-56"><option value="">Todas las bodegas</option>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select>
          <input name="q" defaultValue={sp.q} className="input w-64" placeholder="Producto" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="critico" value="1" defaultChecked={!!sp.critico} className="size-4" /> Sólo stock crítico</label>
          <button className="btn-secundario">Filtrar</button>
          <a className="btn-fantasma" href={`/api/reportes/stock?formato=xlsx&bodega=${sp.bodega ?? ""}&critico=${sp.critico ?? ""}`}>Excel</a>
          <a className="btn-fantasma" href={`/api/reportes/stock?formato=pdf&bodega=${sp.bodega ?? ""}&critico=${sp.critico ?? ""}`}>PDF</a>
        </form>
        <section className="card overflow-x-auto">
          {filas.length === 0 ? <Vacio texto={bodegas.length ? "Sin existencias registradas" : "No hay bodegas. Créelas en la pestaña Bodegas."} /> : (
            <table className="tabla">
              <thead><tr><th>Bodega</th><th>Producto</th><th>Familia</th><th className="text-right">Stock</th><th className="text-right">Mínimo</th><th className="text-right">Costo prom.</th><th className="text-right">Valor</th><th /></tr></thead>
              <tbody>{filas.map((f) => {
                const critico = f.minimo > 0 && f.cantidad <= f.minimo;
                return (
                  <tr key={`${f.bodega_id}-${f.producto_id}`}>
                    <td className="text-xs">{f.bodega}</td>
                    <td><span className="font-mono text-xs text-slate-500">{f.codigo}</span> {f.nombre}</td>
                    <td className="text-xs">{f.familia}</td>
                    <td className="text-right tabular-nums">{fmtNum(f.cantidad)} {f.unidad} {critico && <Badge color="ambar">Crítico</Badge>}</td>
                    <td className="text-right tabular-nums">{fmtNum(f.minimo)}{f.minimo_bodega !== null && <span className="block text-[10px] text-slate-400">por bodega</span>}</td>
                    <td className="text-right tabular-nums">{fmtCLP(f.costo)}</td>
                    <td className="text-right tabular-nums">{fmtCLP(f.cantidad * f.costo)}</td>
                    <td className="text-right whitespace-nowrap">
                      <Link href={`/bodegas/kardex?bodega=${f.bodega_id}&producto=${f.producto_id}`} className="btn-fantasma btn-sm">Kardex</Link>
                      {tiene(u, "bodegas.gestionar") && (
                        <ModalForm boton="Mínimo" claseBoton="btn-fantasma btn-sm" titulo={`Stock mínimo de ${f.nombre} en ${f.bodega}`} url="/api/bodegas/stock" method="PUT" extra={{ bodegaId: f.bodega_id, productoId: f.producto_id }} ancho="max-w-md">
                          <Campo name="stockMinimo" label="Stock mínimo en esta bodega" type="number" min={0} step="any" defaultValue={f.minimo_bodega ?? ""} ayuda="Déjelo vacío para usar el mínimo general del producto" />
                        </ModalForm>
                      )}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <Encabezado titulo="Bodegas y stock" descripcion="Existencias valorizadas, stock mínimo y alertas por bodega" modulo="bodegas"
        acciones={tiene(u, "bodegas.operar") && <Link href="/bodegas/movimientos/nuevo" className="btn-primario">Registrar movimiento</Link>} />
      <Pestanas activa={vista} items={[
        { clave: "stock", texto: "Stock", href: "/bodegas" },
        { clave: "bodegas", texto: "Bodegas", href: "/bodegas?vista=bodegas" },
        { clave: "familias", texto: "Familias de productos", href: "/bodegas?vista=familias" },
      ]} />
      {contenido}
    </>
  );
}
