import { prisma } from "@/lib/db";
import { tiene, type UsuarioSesion } from "@/lib/auth";
import { obtenerMaestro, celda, opciones, type FuenteOpciones } from "@/lib/maestros";
import { MaestroTabla } from "./maestro-tabla";
import type { Opcion } from "../ui/campos";

/** Vista genérica de catálogos: lista con búsqueda, creación, edición y eliminación. */
export async function MaestroVista({ entidad, usuario, q, ocultos }: { entidad: string; usuario: UsuarioSesion; q?: string; ocultos?: Record<string, string> }) {
  const m = obtenerMaestro(entidad);
  const where: Record<string, unknown> = {};
  if (q) where.OR = m.busqueda.map((c) => ({ [c]: { contains: q, mode: "insensitive" } }));
  if (m.campoCentro && usuario.centros) where[m.campoCentro] = { in: usuario.centros };
  const filas = await m.modelo(prisma).findMany({ where, include: m.include, orderBy: m.orderBy, take: 1000 });
  const fuentes = [...new Set(m.campos.map((c) => c.opciones).filter(Boolean))] as FuenteOpciones[];
  const ops: Record<string, Opcion[]> = {};
  for (const f of fuentes) ops[f] = await opciones(f, usuario.centros);
  return (
    <MaestroTabla
      entidad={entidad}
      titulo={m.titulo}
      singular={m.singular}
      puedeEditar={tiene(usuario, m.permisoEditar)}
      columnas={m.columnas.map((c) => c.label)}
      campos={m.campos.map((c) => ({ ...c, opciones: c.opciones ? ops[c.opciones] : undefined }))}
      filas={filas.map((f) => ({
        id: f.id as number,
        celdas: m.columnas.map((c) => celda(f, c)),
        valores: Object.fromEntries(m.campos.map((c) => [c.name, (f[c.name] ?? null) as string | number | boolean | null])),
      }))}
      q={q}
      ocultos={ocultos}
    />
  );
}
