import { prisma, type Tx } from "./db";
import type { Permiso } from "./permisos";

/** Usuarios activos que poseen alguno de los permisos (y acceso al centro, si se indica). */
export async function usuariosConPermiso(db: Tx | typeof prisma, permisos: Permiso[], centroCostoId?: number | null) {
  const us = await db.usuario.findMany({
    where: { activo: true, rol: { permisos: { some: { permiso: { codigo: { in: permisos } } } } } },
    select: { id: true, centros: { select: { centroCostoId: true } }, rol: { select: { permisos: { select: { permiso: { select: { codigo: true } } } } } } },
  });
  return us
    .filter((u) => {
      if (!centroCostoId) return true;
      const global = u.rol.permisos.some((p) => p.permiso.codigo === "acceso.global");
      return global || u.centros.some((c) => c.centroCostoId === centroCostoId);
    })
    .map((u) => u.id);
}

export async function notificar(
  db: Tx | typeof prisma,
  usuarioIds: number[],
  n: { clave: string; tipo: string; titulo: string; mensaje: string; enlace?: string },
) {
  if (!usuarioIds.length) return 0;
  const r = await db.notificacion.createMany({
    data: [...new Set(usuarioIds)].map((usuarioId) => ({ usuarioId, ...n })),
    skipDuplicates: true,
  });
  return r.count;
}
