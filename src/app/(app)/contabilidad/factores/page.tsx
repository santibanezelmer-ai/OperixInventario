import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { ApiForm } from "@/components/ui/formularios";
import { Campo } from "@/components/ui/campos";
import { MESES, toNum } from "@/lib/format";
import { partesLocales } from "@/lib/zona";

export const metadata = { title: "Factores de corrección monetaria" };

export default async function Factores({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const u = await requerirPagina("contabilidad.ver");
  const anio = Number((await searchParams).anio) || partesLocales().anio;
  const factores = await prisma.factorCorreccion.findMany({ where: { anio } });
  const val = (m: number) => { const f = factores.find((x) => x.mesOrigen === m); return f ? String(toNum(f.porcentaje)) : ""; };
  const editable = tiene(u, "contabilidad.factores");
  const anios = await prisma.factorCorreccion.groupBy({ by: ["anio"], orderBy: { anio: "desc" } });
  return (
    <>
      <Encabezado titulo="Factores de corrección monetaria (SII)" descripcion="Porcentajes de actualización administrables. Deben ingresarse desde la publicación oficial del Servicio de Impuestos Internos." modulo="contabilidad" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="flex gap-2"><input name="anio" type="number" min={1990} max={2200} defaultValue={anio} className="input w-32" aria-label="Año" /><button className="btn-secundario">Ver año</button></form>
        {anios.length > 0 && <span className="text-sm text-slate-500">Años con factores: {anios.map((a) => a.anio).join(", ")}</span>}
      </div>
      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        El sistema no incluye ni estima factores tributarios. Ingrese el porcentaje de variación (por ejemplo, 4,5 para 4,5 %) correspondiente a cada mes de origen según la tabla oficial vigente para el ejercicio {anio}. «Saldo inicial» se aplica a los bienes existentes al inicio del ejercicio.
      </div>
      <ApiForm url="/api/contabilidad/factores" textoBoton="Guardar factores" extra={{ anio }} className="card card-body space-y-4">
        <fieldset disabled={!editable} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {["Saldo inicial", ...MESES].map((m, i) => (
            <Campo key={i} name="porcentajes[]" label={`${m} (%)`} inputMode="decimal" pattern="-?[0-9]+([.,][0-9]{1,4})?" defaultValue={val(i)} placeholder="Sin definir" />
          ))}
        </fieldset>
        <Campo name="fuente" label="Fuente / referencia oficial" maxLength={300} defaultValue={factores[0]?.fuente ?? ""} placeholder="Ej.: Tabla SII de corrección monetaria publicada para el ejercicio" disabled={!editable} />
      </ApiForm>
    </>
  );
}
