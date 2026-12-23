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
  { agrupar, ...n }: { clave: string; tipo: string; titulo: string; mensaje: string; enlace?: string; /** Prefijo de clave: si hay un aviso igual sin leer, se actualiza en vez de repetirlo. */ agrupar?: string },
) {
  let ids = [...new Set(usuarioIds)];
  if (agrupar && ids.length) {
    const pendientes = await db.notificacion.findMany({ where: { usuarioId: { in: ids }, leida: false, clave: { startsWith: agrupar } }, select: { id: true, usuarioId: true, mensaje: true } });
    const viejos = pendientes.filter((p) => p.mensaje !== n.mensaje).map((p) => p.id);
    if (viejos.length) await db.notificacion.updateMany({ where: { id: { in: viejos } }, data: { titulo: n.titulo, mensaje: n.mensaje } });
    ids = ids.filter((id) => !pendientes.some((p) => p.usuarioId === id));
  }
  if (!ids.length) return 0;
  const r = await db.notificacion.createMany({
    data: ids.map((usuarioId) => ({ usuarioId, ...n })),
    skipDuplicates: true,
  });
  return r.count;
}
