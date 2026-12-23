import Link from "@/components/ui/enlace";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { fmtFechaHora } from "@/lib/format";

export const metadata = { title: "Solicitudes de productos" };
const PP = 25;

export default async function Solicitudes({ searchParams }: { searchParams: Promise<{ vista?: string; estado?: string; pagina?: string }> }) {
  const u = await requerirPagina("solicitudes.ver", "solicitudes.crear", "solicitudes.atender");
  const sp = await searchParams;
  const atiende = tiene(u, "solicitudes.atender");
  const vista = sp.vista === "mias" || !atiende ? "mias" : "recibidas";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const base = vista === "mias"
    ? { OR: [{ solicitanteId: u.id }, ...(u.centros ? [{ centroCostoId: { in: u.centros } }] : [{}])] }
    : u.centros ? { bodega: { centroCostoId: { in: u.centros } } } : {};
  const where = { ...base, ...(sp.estado === "ABIERTAS" ? { estado: { in: ["PENDIENTE" as const, "APROBADA" as const] } } : sp.estado ? { estado: sp.estado as "PENDIENTE" } : {}) };
  const [total, filas, pendientes] = await Promise.all([
    prisma.solicitudProducto.count({ where }),
    prisma.solicitudProducto.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { centroCosto: true, bodega: true, _count: { select: { detalles: true } } } }),
    atiende ? prisma.solicitudProducto.count({ where: { estado: { in: ["PENDIENTE", "APROBADA"] }, ...(u.centros ? { bodega: { centroCostoId: { in: u.centros } } } : {}) } }) : 0,
  ]);
  const nombres = new Map((await prisma.usuario.findMany({ where: { id: { in: filas.map((f) => f.solicitanteId) } }, select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  return (
    <>
      <Encabezado titulo="Solicitudes de productos" descripcion="Pedidos en línea de materiales fungibles desde los centros a bodega, con aprobación y despacho" modulo="solicitudes"
        acciones={tiene(u, "solicitudes.crear") && <Link href="/solicitudes/nueva" className="btn-primario"><Plus className="size-4" /> Nueva solicitud</Link>} />
      {atiende && <Pestanas activa={vista} items={[{ clave: "recibidas", texto: "Por atender (bodegas)", href: "/solicitudes", contador: pendientes }, { clave: "mias", texto: "De mis centros", href: "/solicitudes?vista=mias" }]} />}
      <section className="card">
        <form className="flex gap-2 border-b border-slate-100 p-3">
          {vista === "mias" && <input type="hidden" name="vista" value="mias" />}
          <select name="estado" defaultValue={sp.estado ?? ""} className="input w-52"><option value="">Todos los estados</option><option value="ABIERTAS">Abiertas</option>{["PENDIENTE", "APROBADA", "ENTREGADA", "ENTREGA_PARCIAL", "RECHAZADA", "ANULADA"].map((e) => <option key={e} value={e}>{e.replace("_", " ").toLowerCase()}</option>)}</select>
          <button className="btn-secundario">Filtrar</button>
        </form>
        {filas.length === 0 ? <Vacio texto="No hay solicitudes" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>N°</th><th>Fecha</th><th>Centro solicitante</th><th>Bodega</th><th>Productos</th><th>Solicitante</th><th>Estado</th></tr></thead>
            <tbody>{filas.map((s) => (
              <tr key={s.id}>
                <td><Link href={`/solicitudes/${s.id}`} className="link font-mono text-xs">{s.numero}</Link></td>
                <td className="text-sm">{fmtFechaHora(s.createdAt)}</td><td className="text-sm">{s.centroCosto.nombre}</td><td className="text-sm">{s.bodega.nombre}</td>
                <td>{s._count.detalles}</td><td className="text-sm">{nombres.get(s.solicitanteId)}</td><td><Badge valor={s.estado} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
