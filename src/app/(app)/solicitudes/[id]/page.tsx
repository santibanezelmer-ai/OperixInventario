import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta } from "@/components/ui/basicos";
import { ApiButton } from "@/components/ui/formularios";
import { fmtFechaHora, fmtNum, toNum } from "@/lib/format";
import { Despacho } from "./despacho";

export const metadata = { title: "Solicitud de productos" };

export default async function SolicitudPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("solicitudes.ver", "solicitudes.crear", "solicitudes.atender");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const s = await prisma.solicitudProducto.findUnique({ where: { id }, include: { centroCosto: true, bodega: true, movimiento: true, detalles: { include: { producto: true } } } });
  if (!s) notFound();
  const veCentro = !u.centros || u.centros.includes(s.centroCostoId) || u.centros.includes(s.bodega.centroCostoId);
  if (s.solicitanteId !== u.id && !veCentro) throw new AppError("No tiene acceso a esta solicitud", 403);
  const stocks = await prisma.stockBodega.findMany({ where: { bodegaId: s.bodegaId, productoId: { in: s.detalles.map((d) => d.productoId) } } });
  const disp = new Map(stocks.map((x) => [x.productoId, toNum(x.cantidad)]));
  const usuarios = new Map((await prisma.usuario.findMany({ where: { id: { in: [s.solicitanteId, s.atendidaPorId ?? 0] } }, select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  const abierta = s.estado === "PENDIENTE" || s.estado === "APROBADA";
  const atiende = tiene(u, "solicitudes.atender") && (!u.centros || u.centros.includes(s.bodega.centroCostoId));
  return (
    <>
      <Encabezado titulo={`Solicitud ${s.numero}`} descripcion={`${s.centroCosto.nombre} → ${s.bodega.nombre}`} migas={<Link className="link" href="/solicitudes">Solicitudes</Link>} modulo="solicitudes"
        acciones={abierta && <>
          {atiende && s.estado === "PENDIENTE" && <ApiButton url={`/api/solicitudes/${s.id}/aprobar`} className="btn-exito" confirmar="¿Aprobar la solicitud?">Aprobar</ApiButton>}
          {atiende && <Despacho id={s.id} detalles={s.detalles.map((d) => ({ id: d.id, nombre: `${d.producto.codigo} — ${d.producto.nombre}`, unidad: d.producto.unidad, solicitada: toNum(d.cantidadSolicitada), disponible: disp.get(d.productoId) ?? 0 }))} />}
          {atiende && <ApiButton url={`/api/solicitudes/${s.id}/rechazar`} className="btn-secundario" motivo={{ etiqueta: "Motivo del rechazo", campo: "respuesta" }} confirmar="Rechazar solicitud">Rechazar</ApiButton>}
          {(s.solicitanteId === u.id || atiende) && <ApiButton url={`/api/solicitudes/${s.id}/anular`} className="btn-fantasma" confirmar="¿Anular esta solicitud pendiente?">Anular</ApiButton>}
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Seguimiento">
          <dl className="grid grid-cols-2 gap-4">
            <Dato label="Estado"><Badge valor={s.estado} /></Dato>
            <Dato label="Solicitada">{fmtFechaHora(s.createdAt)}</Dato>
            <Dato label="Solicitante">{usuarios.get(s.solicitanteId)}</Dato>
            <Dato label="Atendida por">{s.atendidaPorId ? usuarios.get(s.atendidaPorId) : "—"}</Dato>
            <Dato label="Respuesta">{fmtFechaHora(s.fechaRespuesta)}</Dato>
            <Dato label="Salida de bodega">{s.movimiento ? <Link className="link" href={`/bodegas/movimientos?q=${s.movimiento.numero}`}>{s.movimiento.numero}</Link> : "—"}</Dato>
          </dl>
          {s.observacion && <p className="mt-4 text-sm"><span className="label">Observación</span>{s.observacion}</p>}
          {s.respuesta && <p className="mt-2 text-sm"><span className="label">Respuesta de bodega</span>{s.respuesta}</p>}
        </Tarjeta>
        <Tarjeta titulo="Productos" className="lg:col-span-2" sinPadding>
          <table className="tabla">
            <thead><tr><th>Producto</th><th className="text-right">Solicitado</th><th className="text-right">Entregado</th>{abierta && <th className="text-right">Stock en bodega</th>}</tr></thead>
            <tbody>{s.detalles.map((d) => (
              <tr key={d.id}><td>{d.producto.codigo} — {d.producto.nombre}</td><td className="text-right">{fmtNum(d.cantidadSolicitada)} {d.producto.unidad}</td><td className="text-right">{fmtNum(d.cantidadEntregada)}</td>
                {abierta && <td className={`text-right ${(disp.get(d.productoId) ?? 0) < toNum(d.cantidadSolicitada) ? "text-red-600" : ""}`}>{fmtNum(disp.get(d.productoId) ?? 0)}</td>}</tr>
            ))}</tbody>
          </table>
        </Tarjeta>
      </div>
    </>
  );
}
