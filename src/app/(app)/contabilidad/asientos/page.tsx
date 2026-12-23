import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { etiqueta, fmtCLP, fmtFecha, MESES } from "@/lib/format";

export const metadata = { title: "Asientos contables" };
const PP = 30;

export default async function Asientos({ searchParams }: { searchParams: Promise<{ anio?: string; mes?: string; tipo?: string; proceso?: string; pagina?: string }> }) {
  await requerirPagina("contabilidad.ver");
  const sp = await searchParams;
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const where = {
    ...(sp.anio ? { anio: Number(sp.anio) } : {}), ...(sp.mes ? { mes: Number(sp.mes) } : {}),
    ...(sp.tipo ? { tipo: sp.tipo as "BAJA" } : {}), ...(sp.proceso ? { procesoId: Number(sp.proceso) } : {}),
  };
  const [total, filas] = await Promise.all([
    prisma.asientoContable.count({ where }),
    prisma.asientoContable.findMany({ where, orderBy: { numero: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { _count: { select: { lineas: true } } } }),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "pagina") as [string, string][]).toString();
  return (
    <>
      <Encabezado titulo="Asientos contables" descripcion="Asientos generados por depreciación, corrección monetaria y bajas" modulo="contabilidad"
        acciones={<><a className="btn-secundario" href={`/api/reportes/asientos?formato=xlsx&${qs}`}>Exportar a Excel</a><a className="btn-secundario" href={`/api/reportes/asientos?formato=pdf&${qs}`}>PDF</a></>} />
      <form className="card card-body mb-4 flex flex-wrap gap-2">
        <input name="anio" type="number" defaultValue={sp.anio} className="input w-28" placeholder="Año" />
        <select name="mes" defaultValue={sp.mes ?? ""} className="input w-40"><option value="">Todos los meses</option>{MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
        <select name="tipo" defaultValue={sp.tipo ?? ""} className="input w-56"><option value="">Todos los tipos</option>{["DEPRECIACION", "CORRECCION_MONETARIA", "BAJA", "AJUSTE"].map((t) => <option key={t} value={t}>{etiqueta(t)}</option>)}</select>
        <button className="btn-secundario">Filtrar</button>
      </form>
      <section className="card">
        {filas.length === 0 ? <Vacio texto="No hay asientos" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>N°</th><th>Fecha</th><th>Tipo</th><th>Glosa</th><th className="text-right">Líneas</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
            <tbody>{filas.map((a) => (
              <tr key={a.id} className={a.anulado ? "opacity-50" : ""}>
                <td><Link href={`/contabilidad/asientos/${a.id}`} className="link">{a.numero}</Link></td>
                <td>{fmtFecha(a.fecha)}</td><td>{etiqueta(a.tipo)}</td><td className="text-sm">{a.glosa}</td>
                <td className="text-right">{a._count.lineas}</td><td className="text-right tabular-nums">{fmtCLP(a.total)}</td>
                <td>{a.anulado ? <Badge valor="ANULADO" /> : <Badge color="verde">Vigente</Badge>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
