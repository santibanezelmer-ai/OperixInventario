import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene, verificarCentroPagina } from "@/lib/auth";
import { EXTENSIONES_ACEPTADAS } from "@/lib/storage";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta } from "@/components/ui/basicos";
import { Adjuntos } from "@/components/activos/adjuntos";
import { etiqueta, fmtCLP, fmtFecha, fmtFechaHora } from "@/lib/format";
import { AccionesMantencion } from "../formularios";

export const metadata = { title: "Mantención" };

export default async function MantencionPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("mantenciones.ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const m = await prisma.mantencion.findUnique({ where: { id }, include: { activo: { include: { centroCosto: true } }, proveedor: true, archivos: { orderBy: { createdAt: "desc" } } } });
  if (!m) notFound();
  verificarCentroPagina(u, m.activo.centroCostoId);
  const gestiona = tiene(u, "mantenciones.gestionar");
  const registrador = m.registradoPorId ? await prisma.usuario.findUnique({ where: { id: m.registradoPorId }, select: { nombre: true } }) : null;
  return (
    <>
      <Encabezado titulo={`Mantención ${m.numero}`} descripcion={`${m.activo.codigo} — ${m.activo.descripcion}`} migas={<Link className="link" href="/mantenciones">Mantenciones</Link>} modulo="mantenciones"
        acciones={gestiona && <AccionesMantencion id={m.id} estado={m.estado} tipo={m.tipo} periodica={!!m.periodicidadMeses} />} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Datos" className="lg:col-span-2">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Dato label="Estado"><Badge valor={m.estado} /></Dato>
            <Dato label="Tipo">{etiqueta(m.tipo)}{m.periodicidadMeses ? ` · cada ${m.periodicidadMeses} meses` : ""}</Dato>
            <Dato label="En garantía">{m.enGarantia ? "Sí" : "No"}</Dato>
            <Dato label="Bien"><Link className="link" href={`/activos/${m.activo.id}`}>{m.activo.codigo}</Link></Dato>
            <Dato label="Centro">{m.activo.centroCosto.nombre}</Dato>
            <Dato label="Proveedor">{m.proveedor?.razonSocial ?? "—"}</Dato>
            <Dato label="Programada">{fmtFecha(m.fechaProgramada)}</Dato>
            <Dato label="Inicio">{fmtFechaHora(m.fechaInicio)}</Dato>
            <Dato label="Término">{fmtFechaHora(m.fechaTermino)}</Dato>
            <Dato label="Costo">{fmtCLP(m.costo)}</Dato>
            <Dato label="Registrada por">{registrador?.nombre ?? "—"}</Dato>
          </dl>
          <div className="mt-4 space-y-3 text-sm">
            <div><p className="label">Descripción</p><p className="whitespace-pre-line">{m.descripcion}</p></div>
            {m.diagnostico && <div><p className="label">Diagnóstico</p><p className="whitespace-pre-line">{m.diagnostico}</p></div>}
            {m.solucion && <div><p className="label">Trabajos / solución</p><p className="whitespace-pre-line">{m.solucion}</p></div>}
          </div>
        </Tarjeta>
        <Tarjeta titulo="Fotos y documentos">
          <Adjuntos entidad="mantencion" entidadId={m.id} aceptar={EXTENSIONES_ACEPTADAS} puedeEditar={gestiona}
            archivos={m.archivos.map((f) => ({ id: f.id, nombre: f.nombreOriginal, categoria: f.categoria, mime: f.mime, tamano: f.tamano, descripcion: f.descripcion, fecha: fmtFecha(f.createdAt, false) }))} />
        </Tarjeta>
      </div>
    </>
  );
}
