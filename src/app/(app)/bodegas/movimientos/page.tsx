import Link from "@/components/ui/enlace";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { etiqueta, fmtCLP, fmtFecha, fmtNum } from "@/lib/format";

export const metadata = { title: "Movimientos de bodega" };
const PP = 25;

export default async function MovBodega({ searchParams }: { searchParams: Promise<{ bodega?: string; tipo?: string; desde?: string; hasta?: string; q?: string; pagina?: string }> }) {
  const u = await requerirPagina("bodegas.ver");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const bodegas = await prisma.bodega.findMany({ where: u.centros ? { centroCostoId: { in: u.centros } } : {}, orderBy: { codigo: "asc" } });
  const ids = bodegas.map((b) => b.id);
  const where = {
    OR: [{ bodegaId: { in: sp.bodega ? [Number(sp.bodega)] : ids } }, { bodegaDestinoId: { in: sp.bodega ? [Number(sp.bodega)] : ids } }],
    ...(sp.tipo ? { tipo: sp.tipo as "ENTRADA" } : {}),
    ...(sp.q ? { numero: { contains: sp.q.trim(), mode: "insensitive" as const } } : {}),
    ...(sp.desde || sp.hasta ? { fecha: { ...(sp.desde ? { gte: new Date(sp.desde) } : {}), ...(sp.hasta ? { lte: new Date(sp.hasta) } : {}) } } : {}),
  };
  const [total, filas, usuarios] = await Promise.all([
    prisma.movimientoBodega.count({ where }),
    prisma.movimientoBodega.findMany({ where, orderBy: [{ fecha: "desc" }, { id: "desc" }], skip: (pagina - 1) * PP, take: PP, include: { bodega: true, bodegaDestino: true, centroDestino: true, proveedor: true, documento: true, detalles: { include: { producto: true } }, solicitud: { select: { id: true, numero: true } } } }),
    prisma.usuario.findMany({ select: { id: true, nombre: true } }),
  ]);
  const nom = new Map(usuarios.map((x) => [x.id, x.nombre]));
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "pagina") as [string, string][]).toString();
  return (
    <>
      <Encabezado titulo="Movimientos de bodega" descripcion="Entradas, salidas, traspasos y ajustes con valorización a costo promedio" modulo="bodegas"
        acciones={<><a className="btn-secundario" href={`/api/reportes/movimientos-bodega?formato=xlsx&${qs}`}>Excel</a>{tiene(u, "bodegas.operar") && <Link href="/bodegas/movimientos/nuevo" className="btn-primario"><Plus className="size-4" /> Nuevo movimiento</Link>}</>} />
      <form className="card card-body mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} className="input w-40" placeholder="N° movimiento" />
        <select name="bodega" defaultValue={sp.bodega ?? ""} className="input w-52"><option value="">Todas las bodegas</option>{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select>
        <select name="tipo" defaultValue={sp.tipo ?? ""} className="input w-52"><option value="">Todos los tipos</option>{["ENTRADA", "SALIDA", "TRASPASO", "AJUSTE_POSITIVO", "AJUSTE_NEGATIVO"].map((t) => <option key={t} value={t}>{etiqueta(t)}</option>)}</select>
        <input type="date" name="desde" defaultValue={sp.desde} className="input w-40" aria-label="Desde" /><input type="date" name="hasta" defaultValue={sp.hasta} className="input w-40" aria-label="Hasta" />
        <button className="btn-secundario">Filtrar</button>
      </form>
      <section className="card">
        {filas.length === 0 ? <Vacio texto="Sin movimientos" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>N°</th><th>Fecha</th><th>Tipo</th><th>Bodega</th><th>Destino / origen</th><th>Productos</th><th className="text-right">Total</th><th>Usuario</th></tr></thead>
            <tbody>{filas.map((m) => (
              <tr key={m.id}>
                <td className="font-mono text-xs">{m.numero}</td><td>{fmtFecha(m.fecha)}</td><td><Badge color={m.tipo === "ENTRADA" || m.tipo === "AJUSTE_POSITIVO" ? "verde" : m.tipo === "TRASPASO" ? "azul" : "ambar"}>{etiqueta(m.tipo)}</Badge></td>
                <td className="text-xs">{m.bodega.nombre}</td>
                <td className="text-xs">{m.bodegaDestino?.nombre ?? m.centroDestino?.nombre ?? m.proveedor?.razonSocial ?? "—"}{m.documento && <p className="text-slate-500">{etiqueta(m.documento.tipo)} {m.documento.numero}</p>}{m.solicitud && <Link className="link block" href={`/solicitudes/${m.solicitud.id}`}>Solicitud {m.solicitud.numero}</Link>}</td>
                <td className="text-xs">{m.detalles.slice(0, 3).map((d) => <p key={d.id}>{fmtNum(d.cantidad)} × {d.producto.nombre}</p>)}{m.detalles.length > 3 && <p className="text-slate-500">y {m.detalles.length - 3} más</p>}{m.observacion && <p className="text-slate-500 italic">{m.observacion}</p>}</td>
                <td className="text-right tabular-nums">{fmtCLP(m.total)}</td><td className="text-xs">{m.usuarioId ? nom.get(m.usuarioId) : ""}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
