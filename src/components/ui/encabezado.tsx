import { prisma } from "@/lib/db";
import { BotonTutoriales } from "./tutoriales";

/** Encabezado de página con acciones y acceso a los videos tutoriales del módulo. */
export async function Encabezado({ titulo, descripcion, modulo, acciones, migas }: {
  titulo: string; descripcion?: string; modulo?: string; acciones?: React.ReactNode; migas?: React.ReactNode;
}) {
  const tutoriales = modulo
    ? await prisma.tutorial.findMany({ where: { modulo }, orderBy: [{ orden: "asc" }, { id: "asc" }], select: { id: true, titulo: true, descripcion: true, url: true, archivoId: true } })
    : [];
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {migas && <div className="mb-1 text-xs text-slate-500">{migas}</div>}
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{titulo}</h1>
        {descripcion && <p className="mt-1 text-sm text-slate-500">{descripcion}</p>}
      </div>
      <div className="no-print flex flex-wrap items-center gap-2">
        {modulo && <BotonTutoriales modulo={modulo} tutoriales={tutoriales} />}
        {acciones}
      </div>
    </div>
  );
}
