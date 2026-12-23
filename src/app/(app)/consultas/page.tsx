import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { etiqueta, fmtFechaHora } from "@/lib/format";
import { NuevaConsulta } from "./nueva-consulta";

export const metadata = { title: "Consultas y comunicaciones" };
const PP = 25;

export default async function Consultas({ searchParams }: { searchParams: Promise<{ estado?: string; tipo?: string; activo?: string; pagina?: string }> }) {
  const u = await requerirPagina("consultas.usar");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const visibles = u.centros
    ? { OR: [
        { creadaPorId: u.id },
        { centroOrigenId: { in: u.centros } },
        { centroDestinoId: { in: u.centros } },
        ...(tiene(u, "consultas.gestionar") ? [{ tipo: "CONSULTA_INVENTARIO" as const, centroOrigenId: null }] : []),
      ] }
    : {};
  const where = { ...visibles, ...(sp.estado ? { estado: sp.estado as "ABIERTA" } : {}), ...(sp.tipo ? { tipo: sp.tipo as "CONSULTA_INVENTARIO" } : {}), ...(Number(sp.activo) > 0 ? { activoId: Number(sp.activo) } : {}) };
  const [total, filas, centros] = await Promise.all([
    prisma.consulta.count({ where }),
    prisma.consulta.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { centroOrigen: true, centroDestino: true, activo: { select: { codigo: true } }, _count: { select: { mensajes: true } } } }),
    prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }),
  ]);
  const opc = centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }));
  const propios = u.centros ? opc.filter((c) => u.centros!.includes(Number(c.value))) : opc;
  return (
    <>
      <Encabezado titulo="Consultas y comunicaciones" descripcion="Consultas al Encargado de Inventario y comunicación entre centros, con seguimiento" modulo="consultas"
        acciones={<NuevaConsulta centrosPropios={propios} centros={opc} activoInicial={Number(sp.activo) || undefined} />} />
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <select name="tipo" defaultValue={sp.tipo ?? ""} className="input w-60"><option value="">Todos los tipos</option><option value="CONSULTA_INVENTARIO">Consulta al Encargado</option><option value="COMUNICACION_CENTROS">Comunicación entre centros</option></select>
          <select name="estado" defaultValue={sp.estado ?? ""} className="input w-44"><option value="">Todos los estados</option><option value="ABIERTA">Abierta</option><option value="RESPONDIDA">Respondida</option><option value="CERRADA">Cerrada</option></select>
          <button className="btn-secundario">Filtrar</button>
        </form>
        {filas.length === 0 ? <Vacio texto="No hay consultas" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>N°</th><th>Asunto</th><th>Tipo</th><th>Origen → destino</th><th>Mensajes</th><th>Actualizada</th><th>Estado</th></tr></thead>
            <tbody>{filas.map((c) => (
              <tr key={c.id}>
                <td><Link className="link font-mono text-xs" href={`/consultas/${c.id}`}>{c.numero}</Link></td>
                <td><Link className="link" href={`/consultas/${c.id}`}>{c.asunto}</Link>{c.activo && <span className="block font-mono text-xs text-slate-500">{c.activo.codigo}</span>}</td>
                <td className="text-xs">{c.tipo === "CONSULTA_INVENTARIO" ? "Al Encargado" : "Entre centros"}</td>
                <td className="text-xs">{c.centroOrigen?.nombre ?? "—"} → {c.centroDestino?.nombre ?? "Encargado de Inventario"}</td>
                <td>{c._count.mensajes}</td><td className="text-sm">{fmtFechaHora(c.updatedAt)}</td>
                <td><Badge valor={c.estado}>{etiqueta(c.estado)}</Badge></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
