import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene, verificarCentroPagina } from "@/lib/auth";
import { EXTENSIONES_ACEPTADAS } from "@/lib/storage";
import { hoyDate } from "@/lib/periodos";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta } from "@/components/ui/basicos";
import { ApiButton } from "@/components/ui/formularios";
import { Adjuntos } from "@/components/activos/adjuntos";
import { fmtFecha, isoDate } from "@/lib/format";
import { FormGarantia } from "../../formularios";

export const metadata = { title: "Garantía" };

export default async function GarantiaPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("mantenciones.ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const g = await prisma.garantia.findUnique({ where: { id }, include: { activo: true, proveedor: true, archivos: { orderBy: { createdAt: "desc" } } } });
  if (!g) notFound();
  verificarCentroPagina(u, g.activo.centroCostoId);
  const gestiona = tiene(u, "mantenciones.gestionar");
  const proveedores = gestiona ? await prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }) : [];
  const vencida = g.fechaVencimiento < hoyDate();
  return (
    <>
      <Encabezado titulo={`Garantía de ${g.activo.codigo}`} descripcion={g.activo.descripcion} migas={<Link className="link" href="/mantenciones?vista=garantias">Garantías</Link>} modulo="mantenciones"
        acciones={gestiona && <>
          <FormGarantia id={g.id} proveedores={proveedores.map((p) => ({ value: p.id, label: `${p.razonSocial} (${p.rut})` }))} valores={{ activoId: g.activoId, proveedorId: g.proveedorId, fechaInicio: isoDate(g.fechaInicio), fechaVencimiento: isoDate(g.fechaVencimiento), cobertura: g.cobertura, numeroDocumento: g.numeroDocumento }} />
          <ApiButton url={`/api/garantias/${g.id}`} method="DELETE" className="btn-fantasma" confirmar="¿Eliminar esta garantía?" exito="/mantenciones?vista=garantias">Eliminar</ApiButton>
        </>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Datos" className="lg:col-span-2">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Dato label="Estado">{vencida ? <Badge color="gris">Vencida</Badge> : <Badge color="verde">Vigente</Badge>}</Dato>
            <Dato label="Bien"><Link className="link" href={`/activos/${g.activo.id}`}>{g.activo.codigo}</Link></Dato>
            <Dato label="Garante">{g.proveedor?.razonSocial ?? "—"}</Dato>
            <Dato label="Inicio">{fmtFecha(g.fechaInicio)}</Dato>
            <Dato label="Vencimiento">{fmtFecha(g.fechaVencimiento)}</Dato>
            <Dato label="N° documento">{g.numeroDocumento ?? "—"}</Dato>
          </dl>
          <div className="mt-4 text-sm"><p className="label">Cobertura</p><p className="whitespace-pre-line">{g.cobertura}</p></div>
        </Tarjeta>
        <Tarjeta titulo="Certificados y documentos">
          <Adjuntos entidad="garantia" entidadId={g.id} aceptar={EXTENSIONES_ACEPTADAS} puedeEditar={gestiona}
            archivos={g.archivos.map((f) => ({ id: f.id, nombre: f.nombreOriginal, categoria: f.categoria, mime: f.mime, tamano: f.tamano, descripcion: f.descripcion, fecha: fmtFecha(f.createdAt, false) }))} />
        </Tarjeta>
      </div>
    </>
  );
}
