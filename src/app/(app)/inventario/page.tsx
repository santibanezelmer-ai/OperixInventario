import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Vacio } from "@/components/ui/basicos";
import { fmtFecha } from "@/lib/format";
import { NuevaCampana } from "./nueva-campana";

export const metadata = { title: "Inventario físico" };

export default async function Inventario() {
  const u = await requerirPagina("inventario.ver", "inventario.capturar");
  const [campanas, centros] = await Promise.all([
    prisma.campanaInventario.findMany({
      where: u.centros ? { centros: { some: { centroCostoId: { in: u.centros } } } } : {},
      orderBy: { createdAt: "desc" }, include: { centros: { include: { centroCosto: true } }, _count: { select: { detalles: true } } },
    }),
    prisma.centroCosto.findMany({ where: { activo: true, ...(u.centros ? { id: { in: u.centros } } : {}) }, orderBy: { codigo: "asc" } }),
  ]);
  const encontrados = await prisma.campanaDetalle.groupBy({ by: ["campanaId"], where: { encontrado: true }, _count: true });
  const enc = new Map(encontrados.map((e) => [e.campanaId, e._count]));
  return (
    <>
      <Encabezado titulo="Inventario físico" descripcion="Campañas de toma de inventario con lectura de QR y códigos de barras desde dispositivos móviles" modulo="inventario"
        acciones={tiene(u, "inventario.gestionar") && <NuevaCampana centros={centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }))} />} />
      <section className="card">
        {campanas.length === 0 ? <Vacio texto="No hay campañas de inventario" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Código</th><th>Nombre</th><th>Centros</th><th>Inicio</th><th>Avance</th><th>Estado</th><th /></tr></thead>
            <tbody>{campanas.map((c) => {
              const total = c._count.detalles; const e = enc.get(c.id) ?? 0; const pct = total ? Math.round((e / total) * 100) : 0;
              return (
                <tr key={c.id}>
                  <td className="font-mono text-xs"><Link className="link" href={`/inventario/${c.id}`}>{c.codigo}</Link></td>
                  <td className="font-medium">{c.nombre}</td>
                  <td className="text-xs">{c.centros.map((x) => x.centroCosto.nombre).join(", ")}</td>
                  <td>{fmtFecha(c.fechaInicio)}</td>
                  <td className="w-48">{c.estado === "PLANIFICADA" ? <span className="text-xs text-slate-500">No iniciada</span> : <><div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div><span className="text-xs text-slate-600">{e} de {total} ({pct}%)</span></>}</td>
                  <td><Badge valor={c.estado} /></td>
                  <td className="text-right whitespace-nowrap">
                    {c.estado === "EN_CURSO" && tiene(u, "inventario.capturar") && <Link className="btn-primario btn-sm" href={`/inventario/${c.id}/captura`}>Capturar</Link>}
                    <Link className="btn-fantasma btn-sm" href={`/inventario/${c.id}`}>Resultados</Link>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
