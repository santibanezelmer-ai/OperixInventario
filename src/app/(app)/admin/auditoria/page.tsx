import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Paginacion, Vacio } from "@/components/ui/basicos";
import { fmtFechaHora } from "@/lib/format";
import { leerFechaHora } from "@/lib/zona";

export const metadata = { title: "Auditoría" };
const PP = 50;
type Sp = { usuario?: string; entidad?: string; accion?: string; entidadId?: string; q?: string; desde?: string; hasta?: string; pagina?: string; ver?: string };

export default async function Auditoria({ searchParams }: { searchParams: Promise<Sp> }) {
  await requerirPagina("admin.auditoria");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const where = {
    ...(sp.usuario ? { usuarioId: Number(sp.usuario) } : {}), ...(sp.entidad ? { entidad: sp.entidad } : {}), ...(sp.accion ? { accion: sp.accion } : {}),
    ...(sp.entidadId ? { entidadId: sp.entidadId } : {}), ...(sp.q ? { descripcion: { contains: sp.q, mode: "insensitive" as const } } : {}),
    ...(sp.desde || sp.hasta ? { createdAt: { ...(sp.desde ? { gte: leerFechaHora(`${sp.desde}T00:00:00`) } : {}), ...(sp.hasta ? { lte: leerFechaHora(`${sp.hasta}T23:59:59`) } : {}) } } : {}),
  };
  const [total, filas, usuarios, entidades, acciones] = await Promise.all([
    prisma.auditoria.count({ where }),
    prisma.auditoria.findMany({ where, orderBy: { id: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { usuario: { select: { nombre: true, email: true } } } }),
    prisma.usuario.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
    prisma.auditoria.findMany({ distinct: ["entidad"], select: { entidad: true }, orderBy: { entidad: "asc" } }),
    prisma.auditoria.findMany({ distinct: ["accion"], select: { accion: true }, orderBy: { accion: "asc" } }),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "pagina" && k !== "ver") as [string, string][]).toString();
  return (
    <>
      <Encabezado titulo="Auditoría" descripcion="Registro inalterable de operaciones: quién, qué, cuándo, desde dónde y los valores antes y después"
        acciones={<><a className="btn-secundario" href={`/api/reportes/auditoria?formato=xlsx&${qs}`}>Excel</a><a className="btn-secundario" href={`/api/reportes/auditoria?formato=pdf&${qs}`}>PDF</a></>} />
      <form className="card card-body mb-4 flex flex-wrap gap-2">
        <select name="usuario" defaultValue={sp.usuario ?? ""} className="input w-52"><option value="">Todos los usuarios</option>{usuarios.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
        <select name="entidad" defaultValue={sp.entidad ?? ""} className="input w-52"><option value="">Todas las entidades</option>{entidades.map((e) => <option key={e.entidad} value={e.entidad}>{e.entidad}</option>)}</select>
        <select name="accion" defaultValue={sp.accion ?? ""} className="input w-44"><option value="">Todas las acciones</option>{acciones.map((a) => <option key={a.accion} value={a.accion}>{a.accion}</option>)}</select>
        <input name="entidadId" defaultValue={sp.entidadId} className="input w-28" placeholder="ID" />
        <input name="q" defaultValue={sp.q} className="input w-56" placeholder="Texto en descripción" />
        <input type="date" name="desde" defaultValue={sp.desde} className="input w-40" aria-label="Desde" /><input type="date" name="hasta" defaultValue={sp.hasta} className="input w-40" aria-label="Hasta" />
        <button className="btn-secundario">Filtrar</button>
      </form>
      <section className="card">
        {filas.length === 0 ? <Vacio /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Descripción</th><th>Origen</th></tr></thead>
            <tbody>{filas.map((a) => (
              <tr key={String(a.id)} className="align-top">
                <td className="text-xs whitespace-nowrap">{fmtFechaHora(a.createdAt)}</td>
                <td className="text-xs">{a.usuario?.nombre ?? "Sistema"}</td>
                <td className="font-mono text-xs">{a.accion}</td>
                <td className="text-xs">{a.entidad}{a.entidadId && ` #${a.entidadId}`}</td>
                <td className="max-w-xl text-sm">{a.descripcion}
                  {(a.datosAntes || a.datosDespues) && (
                    <details className="mt-1 text-xs"><summary className="cursor-pointer text-marca-700">Ver datos</summary>
                      <div className="mt-1 grid gap-2 md:grid-cols-2">
                        {a.datosAntes && <pre className="max-h-48 overflow-auto rounded bg-red-50 p-2">{JSON.stringify(a.datosAntes, null, 1)}</pre>}
                        {a.datosDespues && <pre className="max-h-48 overflow-auto rounded bg-emerald-50 p-2">{JSON.stringify(a.datosDespues, null, 1)}</pre>}
                      </div>
                    </details>
                  )}
                </td>
                <td className="text-xs text-slate-500">{a.ip ?? "—"}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
