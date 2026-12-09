import Link from "next/link";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio, Kpi } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { ApiButton, ModalForm, CampoCaptura } from "@/components/ui/formularios";
import { CampoSelect, CampoArea } from "@/components/ui/campos";
import { fmtFechaHora, hoyISO } from "@/lib/format";
import { NuevoPrestamo } from "./nuevo-prestamo";

export const metadata = { title: "Préstamos" };
const PP = 25;
type Sp = { vista?: string; estado?: string; dia?: string; activo?: string; q?: string; pagina?: string };

export default async function Prestamos({ searchParams }: { searchParams: Promise<Sp> }) {
  const u = await requerirPagina("prestamos.ver");
  const sp = await searchParams;
  const vista = sp.vista === "listado" || sp.estado || sp.activo || sp.q ? "listado" : "agenda";
  const ahora = new Date();
  const alcance = u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {};
  const gestor = tiene(u, "prestamos.gestionar");
  const [nSol, nAtr, nEnt] = await Promise.all([
    prisma.prestamo.count({ where: { estado: "SOLICITADO", ...alcance } }),
    prisma.prestamo.count({ where: { estado: "ENTREGADO", fechaDevolucionPrevista: { lt: ahora }, ...alcance } }),
    prisma.prestamo.count({ where: { estado: "ENTREGADO", ...alcance } }),
  ]);
  const incl = { activo: { select: { id: true, codigo: true, descripcion: true, situacion: true } }, responsable: { select: { nombre: true, rut: true } } } as const;
  type Fila = Awaited<ReturnType<typeof prisma.prestamo.findMany<{ include: typeof incl }>>>[number];

  const acciones = (p: Fila) => {
    const r: React.ReactNode[] = [];
    if (gestor && p.estado === "SOLICITADO") r.push(<ApiButton key="ap" url={`/api/prestamos/${p.id}/aprobar`} className="btn-exito btn-sm" confirmar={`¿Aprobar el préstamo ${p.numero}?`}>Aprobar</ApiButton>);
    if (gestor && (p.estado === "SOLICITADO" || p.estado === "APROBADO")) r.push(<ApiButton key="re" url={`/api/prestamos/${p.id}/rechazar`} motivo={{ etiqueta: "Motivo del rechazo", campo: "observacion" }} confirmar={`Rechazar ${p.numero}`}>Rechazar</ApiButton>);
    if (gestor && p.estado === "APROBADO") r.push(
      <ModalForm key="en" boton="Entregar" claseBoton="btn-primario btn-sm" titulo={`Entregar ${p.activo.codigo}`} url={`/api/prestamos/${p.id}/entregar`} textoBoton="Registrar entrega" ancho="max-w-lg" adjuntarA="prestamo" adjuntarId={p.id}>
        <p className="text-sm text-slate-600">Se registrará la entrega a {p.responsable.nombre} y el bien quedará en situación «en préstamo».</p>
        <CampoArea name="observacion" label="Observación de entrega (accesorios, estado)" maxLength={500} />
        <CampoCaptura etiqueta="Fotos o video del equipo al entregar (opcional)" />
      </ModalForm>);
    if (gestor && p.estado === "ENTREGADO") r.push(
      <ModalForm key="de" boton="Recibir" claseBoton="btn-primario btn-sm" titulo={`Recibir devolución de ${p.activo.codigo}`} url={`/api/prestamos/${p.id}/devolver`} textoBoton="Registrar devolución" ancho="max-w-lg" adjuntarA="prestamo" adjuntarId={p.id}>
        <CampoSelect name="estadoDevolucion" label="Estado en que se recibe" vacio={false} opciones={[{ value: "BUENO", label: "Bueno" }, { value: "REGULAR", label: "Regular" }, { value: "MALO", label: "Malo" }]} />
        <CampoArea name="observacion" label="Observación de devolución" maxLength={500} />
        <CampoCaptura etiqueta="Fotos o video del equipo al recibir (opcional)" />
      </ModalForm>);
    if ((p.estado === "SOLICITADO" || p.estado === "APROBADO") && (gestor || p.solicitadoPorId === u.id)) r.push(<ApiButton key="an" url={`/api/prestamos/${p.id}/anular`} className="btn-fantasma btn-sm" confirmar={`¿Anular el préstamo ${p.numero}?`}>Anular</ApiButton>);
    return <div className="flex flex-wrap justify-end gap-1">{r}</div>;
  };
  const estadoBadge = (p: Fila) => (p.estado === "ENTREGADO" && p.fechaDevolucionPrevista < ahora ? <Badge color="rojo">Atrasado</Badge> : <Badge valor={p.estado} />);
  const tabla = (filas: Fila[], vacio: string) => filas.length === 0 ? <Vacio texto={vacio} /> : (
    <div className="overflow-x-auto"><table className="tabla">
      <thead><tr><th>N°</th><th>Bien</th><th>Responsable</th><th>Retiro</th><th>Devolución prevista</th><th>Estado</th><th /></tr></thead>
      <tbody>{filas.map((p) => (
        <tr key={p.id}>
          <td className="font-mono text-xs"><Link className="link" href={`/prestamos/${p.id}`}>{p.numero}</Link></td>
          <td><Link href={`/activos/${p.activo.id}`} className="link font-mono text-xs">{p.activo.codigo}</Link><span className="block text-sm">{p.activo.descripcion}</span><span className="block max-w-xs truncate text-xs text-slate-500" title={p.motivo}>{p.motivo}</span></td>
          <td className="text-sm">{p.responsable.nombre}<span className="block text-xs text-slate-500">{p.responsable.rut}</span></td>
          <td className="text-sm">{fmtFechaHora(p.fechaRetiro)}{p.fechaEntrega && <span className="block text-xs text-slate-500">Entregado {fmtFechaHora(p.fechaEntrega)}</span>}</td>
          <td className="text-sm">{fmtFechaHora(p.fechaDevolucionPrevista)}{p.fechaDevolucion && <span className="block text-xs text-slate-500">Devuelto {fmtFechaHora(p.fechaDevolucion)}</span>}</td>
          <td>{estadoBadge(p)}{p.observacionResolucion && <span className="block max-w-48 text-xs text-slate-500">{p.observacionResolucion}</span>}</td>
          <td>{acciones(p)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );

  let contenido: React.ReactNode;
  if (vista === "agenda") {
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : hoyISO();
    const [y, m, d] = dia.split("-").map(Number);
    const ini = new Date(y, m - 1, d), fin = new Date(y, m - 1, d + 1);
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    const [retiros, devoluciones, atrasados] = await Promise.all([
      prisma.prestamo.findMany({ where: { ...alcance, estado: { in: ["SOLICITADO", "APROBADO", "ENTREGADO"] }, fechaRetiro: { gte: ini, lt: fin } }, include: incl, orderBy: { fechaRetiro: "asc" } }),
      prisma.prestamo.findMany({ where: { ...alcance, estado: { in: ["ENTREGADO", "DEVUELTO"] }, fechaDevolucionPrevista: { gte: ini, lt: fin } }, include: incl, orderBy: { fechaDevolucionPrevista: "asc" } }),
      prisma.prestamo.findMany({ where: { ...alcance, estado: "ENTREGADO", fechaDevolucionPrevista: { lt: ahora } }, include: incl, orderBy: { fechaDevolucionPrevista: "asc" } }),
    ]);
    contenido = (
      <div className="space-y-4">
        <form className="card card-body flex flex-wrap items-center gap-2">
          <Link className="btn-secundario btn-sm" href={`/prestamos?dia=${iso(new Date(y, m - 1, d - 1))}`}>← Día anterior</Link>
          <input type="date" name="dia" defaultValue={dia} className="input w-44" />
          <button className="btn-secundario btn-sm">Ver</button>
          <Link className="btn-secundario btn-sm" href={`/prestamos?dia=${iso(new Date(y, m - 1, d + 1))}`}>Día siguiente →</Link>
          <Link className="btn-fantasma btn-sm" href="/prestamos">Hoy</Link>
        </form>
        {atrasados.length > 0 && <section className="card border-red-200"><h2 className="border-b border-slate-100 px-5 py-3 font-semibold text-red-700">Préstamos atrasados ({atrasados.length})</h2>{tabla(atrasados, "")}</section>}
        <section className="card"><h2 className="border-b border-slate-100 px-5 py-3 font-semibold">Retiros del día</h2>{tabla(retiros, "No hay retiros programados para este día")}</section>
        <section className="card"><h2 className="border-b border-slate-100 px-5 py-3 font-semibold">Devoluciones del día</h2>{tabla(devoluciones, "No hay devoluciones programadas para este día")}</section>
      </div>
    );
  } else {
    const pagina = Math.max(1, Number(sp.pagina) || 1);
    const where = {
      ...alcance,
      ...(sp.estado === "ATRASADO" ? { estado: "ENTREGADO" as const, fechaDevolucionPrevista: { lt: ahora } } : sp.estado ? { estado: sp.estado as "SOLICITADO" } : {}),
      ...(Number(sp.activo) > 0 ? { activoId: Number(sp.activo) } : {}),
      ...(sp.q ? { OR: [{ numero: { contains: sp.q, mode: "insensitive" as const } }, { activo: { codigo: { contains: sp.q, mode: "insensitive" as const } } }, { responsable: { nombre: { contains: sp.q, mode: "insensitive" as const } } }] } : {}),
    };
    const [total, filas] = await Promise.all([
      prisma.prestamo.count({ where }),
      prisma.prestamo.findMany({ where, include: incl, orderBy: { fechaRetiro: "desc" }, skip: (pagina - 1) * PP, take: PP }),
    ]);
    contenido = (
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <input type="hidden" name="vista" value="listado" />
          {sp.activo && <input type="hidden" name="activo" value={sp.activo} />}
          <input name="q" defaultValue={sp.q} className="input w-64" placeholder="N°, código del bien o responsable" />
          <select name="estado" defaultValue={sp.estado ?? ""} className="input w-48"><option value="">Todos los estados</option>{["SOLICITADO", "APROBADO", "ENTREGADO", "ATRASADO", "DEVUELTO", "RECHAZADO", "ANULADO"].map((e) => <option key={e} value={e}>{e.charAt(0) + e.slice(1).toLowerCase()}</option>)}</select>
          <button className="btn-secundario">Filtrar</button>
          <a className="btn-fantasma" href={`/api/reportes/prestamos?formato=xlsx${sp.estado ? `&estado=${sp.estado}` : ""}`}>Excel</a>
          <a className="btn-fantasma" href={`/api/reportes/prestamos?formato=pdf${sp.estado ? `&estado=${sp.estado}` : ""}`}>PDF</a>
        </form>
        {tabla(filas, "No hay préstamos que coincidan")}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  }

  const [responsables] = await Promise.all([prisma.responsable.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } })]);
  return (
    <>
      <Encabezado titulo="Préstamos de equipos" descripcion="Solicitud, aprobación, entrega y devolución, con agenda diaria y control de atrasos" modulo="prestamos"
        acciones={tiene(u, "prestamos.solicitar") && <NuevoPrestamo responsables={responsables.map((r) => ({ value: r.id, label: `${r.nombre} (${r.rut})` }))} activoInicial={Number(sp.activo) || undefined} />} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Kpi titulo="Solicitudes pendientes" valor={nSol} tono="ambar" href="/prestamos?estado=SOLICITADO" />
        <Kpi titulo="Equipos prestados" valor={nEnt} tono="azul" href="/prestamos?estado=ENTREGADO" />
        <Kpi titulo="Atrasados" valor={nAtr} tono="rojo" href="/prestamos?estado=ATRASADO" />
      </div>
      <Pestanas activa={vista} items={[{ clave: "agenda", texto: "Agenda diaria", href: "/prestamos" }, { clave: "listado", texto: "Todos los préstamos", href: "/prestamos?vista=listado" }]} />
      {contenido}
    </>
  );
}
