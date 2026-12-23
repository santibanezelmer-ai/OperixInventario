import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { parametro } from "@/lib/parametros";
import { hoyDate } from "@/lib/periodos";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio, Kpi } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { etiqueta, fmtCLP, fmtFecha, toNum } from "@/lib/format";
import { NuevaMantencion, FormGarantia } from "./formularios";

export const metadata = { title: "Mantenciones y garantías" };
const PP = 25;
type Sp = { vista?: string; estado?: string; tipo?: string; activo?: string; q?: string; pagina?: string };

export default async function Mantenciones({ searchParams }: { searchParams: Promise<Sp> }) {
  const u = await requerirPagina("mantenciones.ver");
  const sp = await searchParams;
  const vista = ["garantias", "vencimientos"].includes(sp.vista ?? "") ? sp.vista! : "mantenciones";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const alcance = u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {};
  const hoy = hoyDate();
  const [dm, dg] = await Promise.all([parametro("alertas.mantencion_dias"), parametro("alertas.garantia_dias")]);
  const limiteM = new Date(hoy.getTime() + (Number(dm) || 7) * 86400000);
  const limiteG = new Date(hoy.getTime() + (Number(dg) || 30) * 86400000);
  const filtroActivo = Number(sp.activo) > 0 ? { activoId: Number(sp.activo) } : {};
  const filtroQ = sp.q ? { activo: { OR: [{ codigo: { contains: sp.q, mode: "insensitive" as const } }, { descripcion: { contains: sp.q, mode: "insensitive" as const } }] } } : {};
  const [nCurso, nVencidas, nGarVencer, proveedores] = await Promise.all([
    prisma.mantencion.count({ where: { ...alcance, estado: "EN_CURSO" } }),
    prisma.mantencion.count({ where: { ...alcance, estado: "PROGRAMADA", fechaProgramada: { lt: hoy } } }),
    prisma.garantia.count({ where: { ...alcance, fechaVencimiento: { gte: hoy, lte: limiteG } } }),
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
  ]);
  const provOpc = proveedores.map((p) => ({ value: p.id, label: `${p.razonSocial} (${p.rut})` }));
  const actSel = { select: { id: true, codigo: true, descripcion: true, centroCosto: { select: { nombre: true } } } } as const;

  const tablaMant = (filas: Awaited<ReturnType<typeof prisma.mantencion.findMany<{ include: { activo: typeof actSel; proveedor: true } }>>>, vacio: string) => filas.length === 0 ? <Vacio texto={vacio} /> : (
    <div className="overflow-x-auto"><table className="tabla">
      <thead><tr><th>N°</th><th>Bien</th><th>Tipo</th><th>Programada</th><th>Proveedor</th><th className="text-right">Costo</th><th>Estado</th></tr></thead>
      <tbody>{filas.map((m) => (
        <tr key={m.id}>
          <td><Link href={`/mantenciones/${m.id}`} className="link font-mono text-xs">{m.numero}</Link></td>
          <td><Link href={`/activos/${m.activo.id}`} className="link font-mono text-xs">{m.activo.codigo}</Link><span className="block text-sm">{m.activo.descripcion}</span><span className="block max-w-xs truncate text-xs text-slate-500">{m.descripcion}</span></td>
          <td>{etiqueta(m.tipo)}{m.periodicidadMeses && <span className="block text-xs text-slate-500">Cada {m.periodicidadMeses} meses</span>}{m.enGarantia && <span className="block text-xs text-emerald-700">En garantía</span>}</td>
          <td className={m.estado === "PROGRAMADA" && m.fechaProgramada < hoy ? "font-medium text-red-700" : ""}>{fmtFecha(m.fechaProgramada)}</td>
          <td className="text-xs">{m.proveedor?.razonSocial ?? "—"}</td>
          <td className="text-right tabular-nums">{toNum(m.costo) ? fmtCLP(m.costo) : "—"}</td>
          <td><Badge valor={m.estado} /></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
  const garInc = { activo: actSel, proveedor: true } as const;
  const tablaGar = (filas: Awaited<ReturnType<typeof prisma.garantia.findMany<{ include: typeof garInc }>>>, vacio: string) => filas.length === 0 ? <Vacio texto={vacio} /> : (
    <div className="overflow-x-auto"><table className="tabla">
      <thead><tr><th>Bien</th><th>Garante</th><th>Documento</th><th>Inicio</th><th>Vencimiento</th><th>Cobertura</th><th>Estado</th></tr></thead>
      <tbody>{filas.map((g) => {
        const venc = g.fechaVencimiento < hoy, pronto = !venc && g.fechaVencimiento <= limiteG;
        return (
          <tr key={g.id}>
            <td><Link href={`/mantenciones/garantias/${g.id}`} className="link font-mono text-xs">{g.activo.codigo}</Link><span className="block text-sm">{g.activo.descripcion}</span></td>
            <td className="text-xs">{g.proveedor?.razonSocial ?? "—"}</td><td className="text-xs">{g.numeroDocumento ?? "—"}</td>
            <td>{fmtFecha(g.fechaInicio)}</td><td>{fmtFecha(g.fechaVencimiento)}</td>
            <td className="max-w-xs truncate text-xs" title={g.cobertura}>{g.cobertura}</td>
            <td>{venc ? <Badge color="gris">Vencida</Badge> : pronto ? <Badge color="ambar">Por vencer</Badge> : <Badge color="verde">Vigente</Badge>}</td>
          </tr>
        );
      })}</tbody>
    </table></div>
  );

  let contenido: React.ReactNode;
  if (vista === "mantenciones") {
    const where = { ...alcance, ...filtroActivo, ...filtroQ, ...(sp.estado ? { estado: sp.estado as "PROGRAMADA" } : {}), ...(sp.tipo ? { tipo: sp.tipo as "PREVENTIVA" } : {}) };
    const [total, filas] = await Promise.all([
      prisma.mantencion.count({ where }),
      prisma.mantencion.findMany({ where, include: { activo: actSel, proveedor: true }, orderBy: [{ fechaProgramada: "desc" }, { id: "desc" }], skip: (pagina - 1) * PP, take: PP }),
    ]);
    contenido = (
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          {sp.activo && <input type="hidden" name="activo" value={sp.activo} />}
          <input name="q" defaultValue={sp.q} className="input w-64" placeholder="Código o descripción del bien" />
          <select name="tipo" defaultValue={sp.tipo ?? ""} className="input w-44"><option value="">Todos los tipos</option><option value="PREVENTIVA">Preventiva</option><option value="CORRECTIVA">Correctiva</option></select>
          <select name="estado" defaultValue={sp.estado ?? ""} className="input w-44"><option value="">Todos los estados</option><option value="PROGRAMADA">Programada</option><option value="EN_CURSO">En curso</option><option value="COMPLETADA">Completada</option><option value="ANULADA">Anulada</option></select>
          <button className="btn-secundario">Filtrar</button>
        </form>
        {tablaMant(filas, "No hay mantenciones registradas")}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  } else if (vista === "garantias") {
    const where = { ...alcance, ...filtroActivo, ...filtroQ };
    const [total, filas] = await Promise.all([
      prisma.garantia.count({ where }),
      prisma.garantia.findMany({ where, include: garInc, orderBy: { fechaVencimiento: "asc" }, skip: (pagina - 1) * PP, take: PP }),
    ]);
    contenido = (
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3"><input type="hidden" name="vista" value="garantias" /><input name="q" defaultValue={sp.q} className="input w-64" placeholder="Código o descripción del bien" /><button className="btn-secundario">Buscar</button></form>
        {tablaGar(filas, "No hay garantías registradas")}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  } else {
    const [mProx, gProx] = await Promise.all([
      prisma.mantencion.findMany({ where: { ...alcance, estado: "PROGRAMADA", fechaProgramada: { lte: limiteM } }, include: { activo: actSel, proveedor: true }, orderBy: { fechaProgramada: "asc" }, take: 200 }),
      prisma.garantia.findMany({ where: { ...alcance, fechaVencimiento: { gte: hoy, lte: limiteG } }, include: garInc, orderBy: { fechaVencimiento: "asc" }, take: 200 }),
    ]);
    contenido = (
      <div className="space-y-4">
        <section className="card"><h2 className="border-b border-slate-100 px-5 py-3 font-semibold">Mantenciones vencidas o próximas ({dm} días)</h2>{tablaMant(mProx, "No hay mantenciones próximas")}</section>
        <section className="card"><h2 className="border-b border-slate-100 px-5 py-3 font-semibold">Garantías por vencer ({dg} días)</h2>{tablaGar(gProx, "No hay garantías por vencer")}</section>
      </div>
    );
  }

  const gestiona = tiene(u, "mantenciones.gestionar");
  const activoInicial = Number(sp.activo) || undefined;
  return (
    <>
      <Encabezado titulo="Mantenciones y garantías" descripcion="Mantenciones preventivas y correctivas, reparaciones, vencimientos y documentos de respaldo" modulo="mantenciones"
        acciones={gestiona && <><FormGarantia proveedores={provOpc} activoInicial={activoInicial} /><NuevaMantencion proveedores={provOpc} activoInicial={activoInicial} /></>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Kpi titulo="En curso" valor={nCurso} tono="azul" href="/mantenciones?estado=EN_CURSO" />
        <Kpi titulo="Programadas vencidas" valor={nVencidas} tono="rojo" href="/mantenciones?vista=vencimientos" />
        <Kpi titulo="Garantías por vencer" valor={nGarVencer} tono="ambar" href="/mantenciones?vista=vencimientos" />
      </div>
      <Pestanas activa={vista} items={[
        { clave: "mantenciones", texto: "Mantenciones", href: "/mantenciones" },
        { clave: "vencimientos", texto: "Vencimientos y alertas", href: "/mantenciones?vista=vencimientos", contador: nVencidas },
        { clave: "garantias", texto: "Garantías", href: "/mantenciones?vista=garantias" },
      ]} />
      {contenido}
    </>
  );
}
