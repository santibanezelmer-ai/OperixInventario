import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { toNum } from "@/lib/format";
import { Encabezado } from "@/components/ui/encabezado";
import { FormSolicitud } from "./form";

export const metadata = { title: "Nueva solicitud de productos" };

export default async function NuevaSolicitud() {
  const u = await requerirPagina("solicitudes.crear");
  const [centros, bodegas, productos, stocks] = await Promise.all([
    prisma.centroCosto.findMany({ where: { activo: true, ...(u.centros ? { id: { in: u.centros } } : {}) }, orderBy: { codigo: "asc" } }),
    prisma.bodega.findMany({ where: { activa: true }, orderBy: { nombre: "asc" } }),
    prisma.producto.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, select: { id: true, codigo: true, nombre: true, unidad: true } }),
    prisma.stockBodega.findMany({ where: { cantidad: { gt: 0 } }, select: { bodegaId: true, productoId: true, cantidad: true } }),
  ]);
  return (
    <>
      <Encabezado titulo="Nueva solicitud de productos" migas={<Link className="link" href="/solicitudes">Solicitudes</Link>} modulo="solicitudes" />
      <FormSolicitud centros={centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }))} bodegas={bodegas.map((b) => ({ value: b.id, label: b.nombre }))}
        productos={productos.map((p) => ({ value: p.id, label: `${p.codigo} — ${p.nombre}`, unidad: p.unidad }))}
        stock={Object.fromEntries(stocks.map((s) => [`${s.bodegaId}-${s.productoId}`, toNum(s.cantidad)]))} />
    </>
  );
}
