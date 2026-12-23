import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { SolicitudForm } from "./form";

export const metadata = { title: "Nueva solicitud" };

export default async function NuevaSolicitud({ searchParams }: { searchParams: Promise<{ activo?: string; tipo?: string }> }) {
  const u = await requerirPagina("movimientos.solicitar", "bajas.solicitar");
  const sp = await searchParams;
  const tipos = [
    ...(tiene(u, "movimientos.solicitar") ? [{ value: "TRASLADO", label: "Traslado entre centros de costo" }, { value: "CAMBIO_RESPONSABLE", label: "Cambio de responsable" }] : []),
    ...(tiene(u, "bajas.solicitar") ? [{ value: "BAJA", label: "Baja de bienes" }] : []),
  ];
  const [centros, ubicaciones, responsables] = await Promise.all([
    prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }),
    prisma.ubicacion.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }),
    prisma.responsable.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
  ]);
  const tipoInicial = tipos.some((t) => t.value === sp.tipo) ? sp.tipo! : tipos[0]?.value ?? "TRASLADO";
  return (
    <>
      <Encabezado titulo="Nueva solicitud de movimiento" migas={<Link href="/movimientos" className="link">Movimientos</Link>} modulo="movimientos" />
      <SolicitudForm tipos={tipos} tipoInicial={tipoInicial} inicial={sp.activo ? [Number(sp.activo)] : []}
        centros={centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }))}
        ubicaciones={ubicaciones.map((x) => ({ value: x.id, label: x.nombre, centro: x.centroCostoId }))}
        responsables={responsables.map((r) => ({ value: r.id, label: `${r.nombre} (${r.rut})` }))} />
    </>
  );
}
