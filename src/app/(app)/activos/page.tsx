import Link from "@/components/ui/enlace";
import { Plus, FileSpreadsheet, FileText, QrCode } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { whereActivos, type FiltrosActivo } from "@/lib/filtros-activos";
import { arbolClasificaciones } from "@/lib/catalogos";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { fmtCLP, toNum } from "@/lib/format";

export const metadata = { title: "Bienes" };
const POR_PAGINA = 25;

export default async function ActivosPage({ searchParams }: { searchParams: Promise<FiltrosActivo & { pagina?: string }> }) {
  const u = await requerirPagina("activos.ver");
  const sp = { situacion: "ACTIVOS", ...(await searchParams) };
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const where = await whereActivos(sp, u);
  const [total, filas, centros, arbol, responsables] = await Promise.all([
    prisma.activo.count({ where }),
    prisma.activo.findMany({
      where, orderBy: { codigo: "asc" }, skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA,
      include: { clasificacion: { select: { nombre: true } }, centroCosto: { select: { nombre: true } }, ubicacion: { select: { nombre: true } }, responsable: { select: { nombre: true } } },
    }),
    prisma.centroCosto.findMany({ where: u.centros ? { id: { in: u.centros } } : {}, orderBy: { codigo: "asc" } }),
    arbolClasificaciones(),
    prisma.responsable.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "pagina") as [string, string][]).toString();

  return (
    <>
      <Encabezado titulo="Bienes y activos fijos" descripcion="Registro patrimonial con ficha individual, historial y etiquetado" modulo="activos" acciones={<>
        <a className="btn-secundario" href={`/api/reportes/activos?formato=xlsx&${qs}`}><FileSpreadsheet className="size-4" /> Excel</a>
        <a className="btn-secundario" href={`/api/reportes/activos?formato=pdf&${qs}`}><FileText className="size-4" /> PDF</a>
        {tiene(u, "etiquetas.imprimir") && <Link className="btn-secundario" href={`/etiquetas?${qs}`}><QrCode className="size-4" /> Etiquetas</Link>}
        {tiene(u, "activos.crear") && <Link className="btn-secundario" href="/carga-inicial"><FileSpreadsheet className="size-4" /> Carga Excel</Link>}
        {tiene(u, "activos.crear") && <Link className="btn-primario" href="/activos/nuevo"><Plus className="size-4" /> Registrar bien</Link>}
      </>} />

      <form className="card card-body mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <input name="q" defaultValue={sp.q} className="input lg:col-span-2" placeholder="Código, descripción, marca, modelo o serie" aria-label="Buscar" />
        <select name="centro" defaultValue={sp.centro ?? ""} className="input" aria-label="Centro de costo"><option value="">Todos los centros</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        <select name="clasificacion" defaultValue={sp.clasificacion ?? ""} className="input" aria-label="Clasificación"><option value="">Todas las clasificaciones</option>{arbol.todas.map((c) => <option key={c.id} value={c.id}>{"· ".repeat(c.nivel - 1)}{c.codigo} {c.nombre}</option>)}</select>
        <select name="situacion" defaultValue={sp.situacion ?? "ACTIVOS"} className="input" aria-label="Situación">
          <option value="ACTIVOS">Vigentes (sin bajas)</option><option value="">Todas las situaciones</option><option value="VIGENTE">Vigente</option><option value="EN_PRESTAMO">En préstamo</option><option value="EN_MANTENCION">En mantención</option><option value="BAJA_SOLICITADA">Baja solicitada</option><option value="DADO_DE_BAJA">Dado de baja</option>
        </select>
        <select name="responsable" defaultValue={sp.responsable ?? ""} className="input" aria-label="Responsable"><option value="">Todos los responsables</option>{responsables.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
        <select name="estado" defaultValue={sp.estado ?? ""} className="input" aria-label="Estado"><option value="">Cualquier estado</option><option value="BUENO">Bueno</option><option value="REGULAR">Regular</option><option value="MALO">Malo</option></select>
        <div className="flex gap-2 lg:col-span-5 lg:justify-end"><Link href="/activos" className="btn-fantasma">Limpiar</Link><button className="btn-primario">Filtrar</button></div>
      </form>

      <section className="card">
        {filas.length === 0 ? <Vacio texto="No se encontraron bienes con los filtros indicados">{tiene(u, "activos.crear") && <Link className="btn-primario mt-2" href="/activos/nuevo">Registrar el primer bien</Link>}</Vacio> : (
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead><tr><th>Código</th><th>Descripción</th><th>Clasificación</th><th>Centro / ubicación</th><th>Responsable</th><th>Situación</th><th className="text-right">Valor libro</th></tr></thead>
              <tbody>
                {filas.map((a) => (
                  <tr key={a.id}>
                    <td><Link className="link font-mono text-xs" href={`/activos/${a.id}`}>{a.codigo}</Link></td>
                    <td><p className="font-medium text-slate-900">{a.descripcion}</p><p className="text-xs text-slate-500">{[a.marca, a.modelo, a.serie && `S/N ${a.serie}`].filter(Boolean).join(" · ")}</p></td>
                    <td className="text-slate-600">{a.clasificacion.nombre}</td>
                    <td><p>{a.centroCosto.nombre}</p><p className="text-xs text-slate-500">{a.ubicacion?.nombre}</p></td>
                    <td className="text-slate-600">{a.responsable?.nombre ?? "—"}</td>
                    <td><Badge valor={a.situacion} /></td>
                    <td className="text-right tabular-nums">{fmtCLP(toNum(a.valorActualizado) - toNum(a.depreciacionAcumulada))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={POR_PAGINA} params={sp as Record<string, string>} />
      </section>
    </>
  );
}
