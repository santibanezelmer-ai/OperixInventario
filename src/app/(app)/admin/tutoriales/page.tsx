import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Vacio } from "@/components/ui/basicos";
import { ApiButton } from "@/components/ui/formularios";
import { NuevoTutorial } from "./nuevo-tutorial";
import { MODULOS_TUTORIAL } from "./modulos";

export const metadata = { title: "Videos tutoriales" };

export default async function Tutoriales() {
  await requerirPagina("admin.tutoriales");
  const ts = await prisma.tutorial.findMany({ orderBy: [{ modulo: "asc" }, { orden: "asc" }, { id: "asc" }], include: { archivo: { select: { nombreOriginal: true, tamano: true } } } });
  const nombre = Object.fromEntries(MODULOS_TUTORIAL.map((m) => [m.value, m.label]));
  return (
    <>
      <Encabezado titulo="Videos tutoriales" descripcion="Videos de capacitación por módulo, disponibles en el botón «Tutoriales» de cada pantalla" acciones={<NuevoTutorial />} />
      <section className="card">
        {ts.length === 0 ? <Vacio texto="Aún no hay tutoriales. Suba un video (mp4/webm) o registre un enlace a un video institucional." /> : (
          <table className="tabla">
            <thead><tr><th>Módulo</th><th>Título</th><th>Fuente</th><th>Orden</th><th /></tr></thead>
            <tbody>{ts.map((t) => (
              <tr key={t.id}>
                <td>{nombre[t.modulo] ?? t.modulo}</td>
                <td><p className="font-medium">{t.titulo}</p>{t.descripcion && <p className="text-xs text-slate-500">{t.descripcion}</p>}</td>
                <td className="text-xs">{t.archivoId ? <a className="link" href={`/api/archivos/${t.archivoId}`} target="_blank">{t.archivo?.nombreOriginal} ({Math.round((t.archivo?.tamano ?? 0) / 1048576)} MB)</a> : t.url ? <a className="link" href={t.url} target="_blank" rel="noopener noreferrer">{t.url}</a> : "—"}</td>
                <td>{t.orden}</td>
                <td className="text-right"><ApiButton url={`/api/admin/tutoriales/${t.id}`} method="DELETE" className="btn-fantasma btn-sm" confirmar={`¿Eliminar el tutorial «${t.titulo}»?`}>Eliminar</ApiButton></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}
