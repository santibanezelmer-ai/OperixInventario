import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { ApiButton } from "@/components/ui/formularios";
import { fmtFechaHora } from "@/lib/format";

export const metadata = { title: "Notificaciones" };
const PP = 30;

export default async function Notificaciones({ searchParams }: { searchParams: Promise<{ pagina?: string; solo?: string }> }) {
  const u = await requerirPagina();
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const where = { usuarioId: u.id, ...(sp.solo ? { leida: false } : {}) };
  const [total, filas, noLeidas] = await Promise.all([
    prisma.notificacion.count({ where }),
    prisma.notificacion.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pagina - 1) * PP, take: PP }),
    prisma.notificacion.count({ where: { usuarioId: u.id, leida: false } }),
  ]);
  return (
    <>
      <Encabezado titulo="Notificaciones" descripcion="Alertas automáticas (stock crítico, garantías, préstamos atrasados, mantenciones) y avisos de solicitudes"
        acciones={noLeidas > 0 && <ApiButton url="/api/notificaciones" body={{ todas: true }} className="btn-secundario">Marcar todas como leídas</ApiButton>} />
      <div className="mb-3 flex gap-2 text-sm"><Link className={!sp.solo ? "font-semibold" : "link"} href="/notificaciones">Todas</Link><span>·</span><Link className={sp.solo ? "font-semibold" : "link"} href="/notificaciones?solo=1">No leídas ({noLeidas})</Link></div>
      <section className="card">
        {filas.length === 0 ? <Vacio texto="No tiene notificaciones" /> : (
          <ul className="divide-y divide-slate-100">{filas.map((n) => (
            <li key={n.id} className={`flex items-start justify-between gap-3 px-5 py-3 ${n.leida ? "" : "bg-marca-50/40"}`}>
              <div><p className="text-sm font-medium">{n.enlace ? <Link className="link" href={n.enlace}>{n.titulo}</Link> : n.titulo} {!n.leida && <Badge color="azul">Nueva</Badge>}</p>
                <p className="text-sm text-slate-600">{n.mensaje}</p><p className="text-xs text-slate-400">{fmtFechaHora(n.createdAt)} · {n.tipo.toLowerCase().replaceAll("_", " ")}</p></div>
              {!n.leida && <ApiButton url="/api/notificaciones" body={{ id: n.id }} className="btn-fantasma btn-sm">Marcar leída</ApiButton>}
            </li>
          ))}</ul>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
