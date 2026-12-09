import type { Prisma } from "@prisma/client";
import type { UsuarioSesion } from "./auth";
import { arbolClasificaciones } from "./catalogos";

export interface FiltrosActivo {
  q?: string; centro?: string; clasificacion?: string; situacion?: string; estado?: string; responsable?: string; ubicacion?: string; cuenta?: string; desde?: string; hasta?: string;
}

/** Construye el filtro de bienes aplicando además el alcance de centros del usuario. */
export async function whereActivos(f: FiltrosActivo, u: UsuarioSesion): Promise<Prisma.ActivoWhereInput> {
  const and: Prisma.ActivoWhereInput[] = [];
  if (u.centros) and.push({ centroCostoId: { in: u.centros } });
  if (f.q?.trim()) {
    const q = f.q.trim();
    and.push({ OR: [
      { codigo: { contains: q, mode: "insensitive" } }, { descripcion: { contains: q, mode: "insensitive" } },
      { serie: { contains: q, mode: "insensitive" } }, { marca: { contains: q, mode: "insensitive" } }, { modelo: { contains: q, mode: "insensitive" } },
    ] });
  }
  if (f.centro) and.push({ centroCostoId: Number(f.centro) });
  if (f.ubicacion) and.push({ ubicacionId: Number(f.ubicacion) });
  if (f.responsable) and.push({ responsableId: Number(f.responsable) });
  if (f.situacion) and.push(f.situacion === "ACTIVOS" ? { situacion: { not: "DADO_DE_BAJA" } } : { situacion: f.situacion as never });
  if (f.estado) and.push({ estadoConservacion: f.estado as never });
  if (f.clasificacion) {
    const a = await arbolClasificaciones();
    and.push({ clasificacionId: { in: a.descendientes(Number(f.clasificacion)) } });
  }
  if (f.cuenta) {
    // Bienes cuya clasificación (o un ancestro) usa la cuenta de activo indicada
    const a = await arbolClasificaciones();
    const ids = a.todas.filter((c) => c.cuentaActivoId === Number(f.cuenta)).flatMap((c) => a.descendientes(c.id));
    and.push({ clasificacionId: { in: ids } });
  }
  if (f.desde) and.push({ fechaAdquisicion: { gte: new Date(f.desde) } });
  if (f.hasta) and.push({ fechaAdquisicion: { lte: new Date(f.hasta) } });
  return and.length ? { AND: and } : {};
}
