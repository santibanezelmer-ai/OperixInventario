import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene, verificarCentroPagina } from "@/lib/auth";
import { EXTENSIONES_ACEPTADAS } from "@/lib/storage";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta } from "@/components/ui/basicos";
import { Adjuntos } from "@/components/activos/adjuntos";
import { etiqueta, fmtFecha, fmtFechaHora } from "@/lib/format";

export const metadata = { title: "Préstamo" };

/** Ficha del préstamo: solicitud, aprobación, entrega, devolución y registro audiovisual del equipo. */
export default async function PrestamoPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("prestamos.ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const p = await prisma.prestamo.findUnique({
    where: { id },
    include: { activo: { include: { centroCosto: true } }, responsable: true, archivos: { orderBy: { createdAt: "desc" } } },
  });
  if (!p) notFound();
  verificarCentroPagina(u, p.activo.centroCostoId);
  const ids = [p.solicitadoPorId, p.aprobadoPorId, p.entregadoPorId, p.recibidoPorId].filter((x): x is number => !!x);
  const usuarios = new Map((await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  const atrasado = p.estado === "ENTREGADO" && p.fechaDevolucionPrevista < new Date();
  const puedeAdjuntar = tiene(u, "prestamos.gestionar") || p.solicitadoPorId === u.id;
  return (
    <>
      <Encabezado titulo={`Préstamo ${p.numero}`} descripcion={`${p.activo.codigo} — ${p.activo.descripcion}`} migas={<Link className="link" href="/prestamos?vista=listado">Préstamos</Link>} modulo="prestamos" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Datos del préstamo" className="lg:col-span-2">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Dato label="Estado">{atrasado ? <Badge color="rojo">Atrasado</Badge> : <Badge valor={p.estado} />}</Dato>
            <Dato label="Equipo"><Link className="link" href={`/activos/${p.activo.id}`}>{p.activo.codigo}</Link></Dato>
            <Dato label="Centro">{p.activo.centroCosto.nombre}</Dato>
            <Dato label="Responsable">{p.responsable.nombre} ({p.responsable.rut})</Dato>
            <Dato label="Retiro previsto">{fmtFechaHora(p.fechaRetiro)}</Dato>
            <Dato label="Devolución prevista">{fmtFechaHora(p.fechaDevolucionPrevista)}</Dato>
            <Dato label="Solicitado por">{usuarios.get(p.solicitadoPorId) ?? "—"} · {fmtFecha(p.createdAt)}</Dato>
            <Dato label="Aprobado por">{p.aprobadoPorId ? usuarios.get(p.aprobadoPorId) : "—"}</Dato>
            <Dato label="Entregado">{p.fechaEntrega ? `${fmtFechaHora(p.fechaEntrega)} · ${usuarios.get(p.entregadoPorId ?? 0) ?? ""}` : "—"}</Dato>
            <Dato label="Devuelto">{p.fechaDevolucion ? `${fmtFechaHora(p.fechaDevolucion)} · ${usuarios.get(p.recibidoPorId ?? 0) ?? ""}` : "—"}</Dato>
            <Dato label="Estado al devolver">{p.estadoDevolucion ? etiqueta(p.estadoDevolucion) : "—"}</Dato>
          </dl>
          <div className="mt-4 space-y-3 text-sm">
            <div><p className="label">Motivo / actividad</p><p className="whitespace-pre-line">{p.motivo}</p></div>
            {p.observacionEntrega && <div><p className="label">Observación de entrega</p><p className="whitespace-pre-line">{p.observacionEntrega}</p></div>}
            {p.observacionDevolucion && <div><p className="label">Observación de devolución</p><p className="whitespace-pre-line">{p.observacionDevolucion}</p></div>}
            {p.observacionResolucion && <div><p className="label">Resolución</p><p className="whitespace-pre-line">{p.observacionResolucion}</p></div>}
          </div>
          <p className="mt-4 text-xs text-slate-500">Las acciones (aprobar, entregar, recibir, anular) se realizan desde el <Link className="link" href={`/prestamos?vista=listado&q=${encodeURIComponent(p.numero)}`}>listado de préstamos</Link>.</p>
        </Tarjeta>
        <Tarjeta titulo="Fotos y videos del equipo">
          <Adjuntos entidad="prestamo" entidadId={p.id} aceptar={`image/*,video/*,${EXTENSIONES_ACEPTADAS}`} puedeEditar={puedeAdjuntar}
            archivos={p.archivos.map((f) => ({ id: f.id, nombre: f.nombreOriginal, categoria: f.categoria, mime: f.mime, tamano: f.tamano, descripcion: f.descripcion, fecha: fmtFecha(f.createdAt, false) }))} />
        </Tarjeta>
      </div>
    </>
  );
}
