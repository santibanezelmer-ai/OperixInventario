import { prisma } from "./db";
import type { UsuarioSesion } from "./auth";

/** Árbol de clasificaciones con ruta legible ("Grupo › Clase › Subclase › Tipo"). */
export async function arbolClasificaciones() {
  const todas = await prisma.clasificacion.findMany({ orderBy: { codigo: "asc" } });
  const porId = new Map(todas.map((c) => [c.id, c]));
  const ruta = (id: number): string => {
    const partes: string[] = [];
    let c = porId.get(id);
    while (c) { partes.unshift(c.nombre); c = c.padreId ? porId.get(c.padreId) : undefined; }
    return partes.join(" › ");
  };
  const descendientes = (id: number): number[] => {
    const r = [id];
    for (const c of todas) if (c.padreId === id) r.push(...descendientes(c.id));
    return r;
  };
  return { todas, porId, ruta, descendientes };
}

export async function opcionesActivo(u: UsuarioSesion) {
  const wc = u.centros ? { id: { in: u.centros } } : {};
  const [arbol, centros, ubicaciones, responsables, proveedores, documentos] = await Promise.all([
    arbolClasificaciones(),
    prisma.centroCosto.findMany({ where: { activo: true, ...wc }, orderBy: { codigo: "asc" } }),
    prisma.ubicacion.findMany({ where: { activo: true, ...(u.centros ? { centroCostoId: { in: u.centros } } : {}) }, orderBy: { codigo: "asc" } }),
    prisma.responsable.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
    prisma.proveedor.findMany({ where: { activo: true }, orderBy: { razonSocial: "asc" } }),
    prisma.documentoAdquisicion.findMany({ orderBy: { fecha: "desc" }, take: 500, include: { proveedor: true } }),
  ]);
  return {
    clasificaciones: arbol.todas.filter((c) => c.nivel === 4 && c.activa).map((c) => ({ value: c.id, label: `${c.codigo} — ${arbol.ruta(c.id)}`, vida: c.vidaUtilMeses })),
    centros: centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` })),
    ubicaciones: ubicaciones.map((x) => ({ value: x.id, label: `${x.codigo} — ${x.nombre}`, centro: x.centroCostoId })),
    responsables: responsables.map((r) => ({ value: r.id, label: `${r.nombre} (${r.rut})`, centro: r.centroCostoId })),
    proveedores: proveedores.map((p) => ({ value: p.id, label: `${p.razonSocial} (${p.rut})` })),
    documentos: documentos.map((d) => ({ value: d.id, label: `${d.tipo.replace("_", " ")} N° ${d.numero} — ${d.proveedor?.razonSocial ?? "s/proveedor"}`, proveedor: d.proveedorId })),
  };
}
export type OpcionesActivo = Awaited<ReturnType<typeof opcionesActivo>>;
