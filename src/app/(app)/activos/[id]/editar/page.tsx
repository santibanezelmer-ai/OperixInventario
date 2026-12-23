import Link from "@/components/ui/enlace";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, verificarCentroPagina } from "@/lib/auth";
import { opcionesActivo } from "@/lib/catalogos";
import { Encabezado } from "@/components/ui/encabezado";
import { ActivoForm } from "@/components/activos/activo-form";
import { isoDate, toNum } from "@/lib/format";

export default async function EditarActivo({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("activos.editar");
  const a = await prisma.activo.findUnique({ where: { id: Number((await params).id) || 0 } });
  if (!a) notFound();
  verificarCentroPagina(u, a.centroCostoId);
  if (a.situacion === "DADO_DE_BAJA") redirect(`/activos/${a.id}`);
  const [opciones, procesos] = await Promise.all([opcionesActivo(u), prisma.procesoDetalle.count({ where: { activoId: a.id, proceso: { estado: "PROCESADO" } } })]);
  return (
    <>
      <Encabezado titulo={`Editar ${a.codigo}`} migas={<><Link href="/activos" className="link">Bienes</Link> › <Link href={`/activos/${a.id}`} className="link">{a.codigo}</Link></>} modulo="activos" />
      <ActivoForm id={a.id} opciones={opciones} valoresBloqueados={procesos > 0} valores={{
        codigo: a.codigo, descripcion: a.descripcion, marca: a.marca ?? "", modelo: a.modelo ?? "", serie: a.serie ?? "",
        clasificacionId: a.clasificacionId, proveedorId: a.proveedorId, documentoId: a.documentoId, fechaAdquisicion: isoDate(a.fechaAdquisicion),
        valorAdquisicion: toNum(a.valorAdquisicion), valorResidual: toNum(a.valorResidual), depreciacionAcumulada: toNum(a.depreciacionAcumulada),
        vidaUtilMeses: a.vidaUtilMeses, depreciable: a.depreciable, centroCostoId: a.centroCostoId, ubicacionId: a.ubicacionId,
        responsableId: a.responsableId, estadoConservacion: a.estadoConservacion, prestable: a.prestable, observaciones: a.observaciones ?? "",
      }} />
    </>
  );
}
