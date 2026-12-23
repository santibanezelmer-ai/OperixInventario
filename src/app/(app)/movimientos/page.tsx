import Link from "@/components/ui/enlace";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { ApiButton } from "@/components/ui/formularios";
import { etiqueta, fmtFechaHora } from "@/lib/format";
import { leerFechaHora } from "@/lib/zona";

export const metadata = { title: "Movimientos" };
const PP = 25;

export default async function Movimientos({ searchParams }: { searchParams: Promise<{ vista?: string; estado?: string; tipo?: string; pagina?: string; desde?: string; hasta?: string }> }) {
  const u = await requerirPagina("movimientos.ver");
  const sp = await searchParams;
  const vista = sp.vista === "historial" ? "historial" : "solicitudes";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const alcance = u.centros ? { detalles: { some: { activo: { centroCostoId: { in: u.centros } } } } } : {};
  const pendientes = await prisma.solicitudMovimiento.count({ where: { estado: "PENDIENTE", tipo: { not: "BAJA" }, ...alcance } });
  const usuarios = new Map((await prisma.usuario.findMany({ select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));

  let contenido: React.ReactNode;
  if (vista === "solicitudes") {
    const where = { tipo: { in: ["TRASLADO", "CAMBIO_RESPONSABLE"] as ("TRASLADO" | "CAMBIO_RESPONSABLE")[] }, ...(sp.estado ? { estado: sp.estado as "PENDIENTE" } : {}), ...alcance };
    const [total, filas] = await Promise.all([
      prisma.solicitudMovimiento.count({ where }),
      prisma.solicitudMovimiento.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { centroDestino: true, responsableDestino: true, ubicacionDestino: true, detalles: { include: { activo: { select: { id: true, codigo: true, descripcion: true } } } } } }),
    ]);
    contenido = (
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <input type="hidden" name="vista" value="solicitudes" />
          <select name="estado" defaultValue={sp.estado ?? ""} className="input w-48"><option value="">Todos los estados</option><option value="PENDIENTE">Pendientes</option><option value="APROBADA">Aprobadas</option><option value="RECHAZADA">Rechazadas</option><option value="ANULADA">Anuladas</option></select>
          <button className="btn-secundario">Filtrar</button>
        </form>
        {filas.length === 0 ? <Vacio texto="No hay solicitudes" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>N°</th><th>Tipo</th><th>Bienes</th><th>Destino</th><th>Motivo</th><th>Solicitante</th><th>Estado</th><th /></tr></thead>
            <tbody>{filas.map((s) => (
              <tr key={s.id}>
                <td className="font-mono text-xs"><Link className="link" href={`/movimientos/${s.id}`}>{s.numero}</Link><span className="block font-sans text-slate-500">{fmtFechaHora(s.createdAt)}</span></td>
                <td>{etiqueta(s.tipo)}</td>
                <td>{s.detalles.slice(0, 3).map((d) => <Link key={d.activo.id} href={`/activos/${d.activo.id}`} className="link block text-xs">{d.activo.codigo} {d.activo.descripcion}</Link>)}{s.detalles.length > 3 && <span className="text-xs text-slate-500">y {s.detalles.length - 3} más</span>}</td>
                <td className="text-xs">{s.centroDestino && <p>{s.centroDestino.nombre}{s.ubicacionDestino && ` · ${s.ubicacionDestino.nombre}`}</p>}{s.responsableDestino && <p>Resp.: {s.responsableDestino.nombre}</p>}</td>
                <td className="max-w-xs text-xs text-slate-600">{s.motivo}{s.observacionResolucion && <p className="mt-1 text-slate-500">Resolución: {s.observacionResolucion}</p>}</td>
                <td className="text-xs">{usuarios.get(s.solicitanteId)}{s.resolutorId && <span className="block text-slate-500">Resolvió: {usuarios.get(s.resolutorId)}</span>}</td>
                <td><Badge valor={s.estado} /></td>
                <td className="text-right whitespace-nowrap">{s.estado === "PENDIENTE" && <div className="flex justify-end gap-1">
                  {tiene(u, "movimientos.aprobar") && <ApiButton url={`/api/movimientos/${s.id}/aprobar`} className="btn-exito btn-sm" motivo={{ etiqueta: "Observación (opcional)", campo: "observacion", obligatorio: false }} confirmar={`Aprobar solicitud ${s.numero}`}>Aprobar</ApiButton>}
                  {tiene(u, "movimientos.aprobar") && <ApiButton url={`/api/movimientos/${s.id}/rechazar`} className="btn-secundario btn-sm" motivo={{ etiqueta: "Motivo del rechazo", campo: "observacion" }} confirmar={`Rechazar solicitud ${s.numero}`}>Rechazar</ApiButton>}
                  {s.solicitanteId === u.id && <ApiButton url={`/api/movimientos/${s.id}/anular`} className="btn-fantasma btn-sm" confirmar="¿Anular esta solicitud?">Anular</ApiButton>}
                </div>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  } else {
    const where = {
      ...(u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {}),
      ...(sp.tipo ? { tipo: sp.tipo as "TRASLADO" } : {}),
      ...(sp.desde || sp.hasta ? { fecha: { ...(sp.desde ? { gte: leerFechaHora(`${sp.desde}T00:00:00`) } : {}), ...(sp.hasta ? { lte: leerFechaHora(`${sp.hasta}T23:59:59`) } : {}) } } : {}),
    };
    const [total, filas] = await Promise.all([
      prisma.movimientoActivo.count({ where }),
      prisma.movimientoActivo.findMany({ where, orderBy: { fecha: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { activo: { select: { id: true, codigo: true, descripcion: true } }, centroOrigen: true, centroDestino: true, responsableOrigen: true, responsableDestino: true } }),
    ]);
    const tipos = ["ALTA", "TRASLADO", "CAMBIO_RESPONSABLE", "CAMBIO_UBICACION", "BAJA", "DESTINO_FINAL", "PRESTAMO", "DEVOLUCION_PRESTAMO", "INGRESO_MANTENCION", "SALIDA_MANTENCION", "ACTUALIZACION"];
    contenido = (
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <input type="hidden" name="vista" value="historial" />
          <select name="tipo" defaultValue={sp.tipo ?? ""} className="input w-56"><option value="">Todos los tipos</option>{tipos.map((t) => <option key={t} value={t}>{etiqueta(t)}</option>)}</select>
          <input type="date" name="desde" defaultValue={sp.desde} className="input w-40" aria-label="Desde" />
          <input type="date" name="hasta" defaultValue={sp.hasta} className="input w-40" aria-label="Hasta" />
          <button className="btn-secundario">Filtrar</button>
          <a className="btn-fantasma" href={`/api/reportes/movimientos?formato=xlsx&tipo=${sp.tipo ?? ""}&desde=${sp.desde ?? ""}&hasta=${sp.hasta ?? ""}`}>Exportar Excel</a>
        </form>
        {filas.length === 0 ? <Vacio /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Fecha</th><th>Bien</th><th>Tipo</th><th>Origen → destino</th><th>Usuario</th><th>Detalle</th></tr></thead>
            <tbody>{filas.map((m) => (
              <tr key={m.id}>
                <td className="text-xs whitespace-nowrap">{fmtFechaHora(m.fecha)}</td>
                <td><Link href={`/activos/${m.activo.id}`} className="link font-mono text-xs">{m.activo.codigo}</Link><p className="text-xs text-slate-600">{m.activo.descripcion}</p></td>
                <td><Badge color="azul">{etiqueta(m.tipo)}</Badge></td>
                <td className="text-xs">{(m.centroOrigen || m.centroDestino) && <p>{m.centroOrigen?.nombre ?? "—"} → {m.centroDestino?.nombre ?? "—"}</p>}{(m.responsableOrigen || m.responsableDestino) && m.responsableOrigenId !== m.responsableDestinoId && <p className="text-slate-500">{m.responsableOrigen?.nombre ?? "—"} → {m.responsableDestino?.nombre ?? "—"}</p>}</td>
                <td className="text-xs">{m.usuarioId ? usuarios.get(m.usuarioId) : "Sistema"}</td>
                <td className="max-w-xs text-xs text-slate-600">{m.detalle}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  }

  return (
    <>
      <Encabezado titulo="Movimientos patrimoniales" descripcion="Traslados, cambios de responsable, aprobaciones e historial con trazabilidad por usuario" modulo="movimientos"
        acciones={(tiene(u, "movimientos.solicitar") || tiene(u, "bajas.solicitar")) && <Link href="/movimientos/nueva" className="btn-primario"><Plus className="size-4" /> Nueva solicitud</Link>} />
      <Pestanas activa={vista} items={[
        { clave: "solicitudes", texto: "Solicitudes de traslado", href: "/movimientos", contador: pendientes },
        { clave: "historial", texto: "Historial de movimientos", href: "/movimientos?vista=historial" },
      ]} />
      {contenido}
    </>
  );
}
