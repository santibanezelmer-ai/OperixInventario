import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene, verificarCentroPagina } from "@/lib/auth";
import { EXTENSIONES_ACEPTADAS } from "@/lib/storage";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta, Vacio } from "@/components/ui/basicos";
import { ApiButton } from "@/components/ui/formularios";
import { Adjuntos } from "@/components/activos/adjuntos";
import { NuevaConsulta } from "../../consultas/nueva-consulta";
import { etiqueta, fmtCLP, fmtFecha, fmtFechaHora } from "@/lib/format";

export const metadata = { title: "Solicitud de movimiento" };

/** Ficha de una solicitud de traslado, cambio de responsable o baja: bienes, resolución, registro audiovisual y consultas del flujo. */
export default async function SolicitudMovimientoPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("movimientos.ver", "bajas.solicitar", "bajas.aprobar", "movimientos.solicitar");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const s = await prisma.solicitudMovimiento.findUnique({
    where: { id },
    include: {
      centroDestino: true, ubicacionDestino: true, responsableDestino: true,
      detalles: { include: { activo: { select: { id: true, codigo: true, descripcion: true, centroCostoId: true, valorActualizado: true, depreciacionAcumulada: true, centroCosto: { select: { nombre: true } } } } } },
      archivos: { orderBy: { createdAt: "desc" } },
      consultas: { orderBy: { updatedAt: "desc" }, select: { id: true, numero: true, asunto: true, estado: true, updatedAt: true } },
    },
  });
  if (!s) notFound();
  for (const d of s.detalles) verificarCentroPagina(u, d.activo.centroCostoId);
  const usuarios = new Map((await prisma.usuario.findMany({ where: { id: { in: [s.solicitanteId, s.resolutorId ?? 0] } }, select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  const esBaja = s.tipo === "BAJA";
  const aprueba = tiene(u, esBaja ? "bajas.aprobar" : "movimientos.aprobar");
  const puedeAdjuntar = s.solicitanteId === u.id || aprueba;
  const centros = await prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } });
  const opc = centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }));
  const propios = u.centros ? opc.filter((c) => u.centros!.includes(Number(c.value))) : opc;
  return (
    <>
      <Encabezado titulo={`${etiqueta(s.tipo)} ${s.numero}`} descripcion={`${s.detalles.length} bien(es) · solicitada el ${fmtFechaHora(s.createdAt)}`} modulo={esBaja ? "bajas" : "movimientos"}
        migas={<Link className="link" href={esBaja ? "/bajas" : "/movimientos"}>{esBaja ? "Bajas" : "Movimientos"}</Link>}
        acciones={<>
          {tiene(u, "consultas.usar") && <NuevaConsulta centrosPropios={propios} centros={opc} solicitudMovId={s.id} asuntoInicial={`Consulta sobre ${etiqueta(s.tipo).toLowerCase()} ${s.numero}`} />}
          {s.estado === "PENDIENTE" && aprueba && !esBaja && <ApiButton url={`/api/movimientos/${s.id}/aprobar`} className="btn-exito" motivo={{ etiqueta: "Observación (opcional)", campo: "observacion", obligatorio: false }} confirmar={`Aprobar ${s.numero}`}>Aprobar</ApiButton>}
          {s.estado === "PENDIENTE" && aprueba && esBaja && <Link className="btn-exito" href="/bajas">Resolver en Bajas</Link>}
          {s.estado === "PENDIENTE" && aprueba && <ApiButton url={`/api/movimientos/${s.id}/rechazar`} className="btn-secundario" motivo={{ etiqueta: "Motivo del rechazo", campo: "observacion" }} confirmar={`Rechazar ${s.numero}`}>Rechazar</ApiButton>}
          {s.estado === "PENDIENTE" && s.solicitanteId === u.id && <ApiButton url={`/api/movimientos/${s.id}/anular`} className="btn-fantasma" confirmar="¿Anular esta solicitud?">Anular</ApiButton>}
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Datos de la solicitud" className="lg:col-span-2">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Dato label="Estado"><Badge valor={s.estado} /></Dato>
            <Dato label="Tipo">{etiqueta(s.tipo)}</Dato>
            <Dato label="Solicitante">{usuarios.get(s.solicitanteId) ?? "—"}</Dato>
            {s.centroDestino && <Dato label="Centro de destino">{s.centroDestino.nombre}</Dato>}
            {s.ubicacionDestino && <Dato label="Ubicación de destino">{s.ubicacionDestino.nombre}</Dato>}
            {s.responsableDestino && <Dato label="Nuevo responsable">{s.responsableDestino.nombre}</Dato>}
            {esBaja && <Dato label="Destino final propuesto">{etiqueta(s.destinoFinal)}</Dato>}
            {s.resolucionNumero && <Dato label="Resolución">{s.resolucionNumero}</Dato>}
            {s.resolutorId && <Dato label="Resuelta por">{usuarios.get(s.resolutorId)} · {fmtFechaHora(s.fechaResolucion)}</Dato>}
          </dl>
          <div className="mt-4 space-y-3 text-sm">
            <div><p className="label">Motivo</p><p className="whitespace-pre-line">{s.motivo}</p></div>
            {s.observacionResolucion && <div><p className="label">Observación de la resolución</p><p className="whitespace-pre-line">{s.observacionResolucion}</p></div>}
          </div>
          <div className="mt-4 overflow-x-auto"><table className="tabla">
            <thead><tr><th>Código</th><th>Descripción</th><th>Centro actual</th>{esBaja && <th className="text-right">Valor libro</th>}</tr></thead>
            <tbody>{s.detalles.map(({ activo: a }) => (
              <tr key={a.id}><td><Link className="link font-mono text-xs" href={`/activos/${a.id}`}>{a.codigo}</Link></td><td>{a.descripcion}</td><td className="text-xs">{a.centroCosto.nombre}</td>
                {esBaja && <td className="text-right tabular-nums">{fmtCLP(Number(a.valorActualizado) - Number(a.depreciacionAcumulada))}</td>}</tr>
            ))}</tbody>
          </table></div>
        </Tarjeta>
        <div className="space-y-4">
          <Tarjeta titulo="Fotos, videos y documentos">
            <Adjuntos entidad="solicitudMov" entidadId={s.id} aceptar={`image/*,video/*,${EXTENSIONES_ACEPTADAS}`} puedeEditar={puedeAdjuntar}
              archivos={s.archivos.map((f) => ({ id: f.id, nombre: f.nombreOriginal, categoria: f.categoria, mime: f.mime, tamano: f.tamano, descripcion: f.descripcion, fecha: fmtFecha(f.createdAt, false) }))} />
          </Tarjeta>
          <Tarjeta titulo="Consultas del flujo">
            {s.consultas.length === 0 ? <Vacio texto="Sin consultas asociadas" /> : (
              <ul className="divide-y divide-slate-100 text-sm">{s.consultas.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2"><Link className="link" href={`/consultas/${c.id}`}>{c.numero} · {c.asunto}</Link><Badge valor={c.estado} /></li>
              ))}</ul>
            )}
          </Tarjeta>
        </div>
      </div>
    </>
  );
}
