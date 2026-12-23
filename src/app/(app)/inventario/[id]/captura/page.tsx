import Link from "@/components/ui/enlace";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Captura } from "./captura";

export default async function CapturaPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("inventario.capturar");
  const id = Number((await params).id) || 0;
  const c = await prisma.campanaInventario.findUnique({ where: { id }, include: { centros: { include: { centroCosto: true } } } });
  if (!c) notFound();
  if (c.estado !== "EN_CURSO") redirect(`/inventario/${id}`);
  const centros = c.centros.filter((x) => !u.centros || u.centros.includes(x.centroCostoId));
  const ubicaciones = await prisma.ubicacion.findMany({ where: { activo: true, centroCostoId: { in: centros.map((x) => x.centroCostoId) } }, orderBy: { codigo: "asc" } });
  return (
    <>
      <Encabezado titulo="Captura de inventario" migas={<><Link className="link" href="/inventario">Inventario</Link> › <Link className="link" href={`/inventario/${id}`}>{c.codigo}</Link></>} modulo="inventario" />
      <Captura campanaId={id} centros={centros.map((x) => ({ value: x.centroCostoId, label: x.centroCosto.nombre }))} ubicaciones={ubicaciones.map((x) => ({ value: x.id, label: x.nombre, centro: x.centroCostoId }))} />
    </>
  );
}
