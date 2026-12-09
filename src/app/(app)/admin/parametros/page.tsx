import { requerirPagina } from "@/lib/auth";
import { obtenerParametros, PARAMETROS_DEFECTO } from "@/lib/parametros";
import { Encabezado } from "@/components/ui/encabezado";
import { ApiForm } from "@/components/ui/formularios";
import { Campo, CampoSelect } from "@/components/ui/campos";

export const metadata = { title: "Parámetros del sistema" };
const SELECTS: Record<string, { value: string; label: string }[]> = {
  "activos.iva_es_costo": [{ value: "true", label: "Sí, el IVA forma parte del costo" }, { value: "false", label: "No, usar valor neto" }],
  "depreciacion.inicio": [{ value: "MES_SIGUIENTE", label: "Desde el mes siguiente a la adquisición" }, { value: "MES_ADQUISICION", label: "Desde el mes de adquisición" }],
};

export default async function Parametros() {
  await requerirPagina("admin.parametros");
  const p = await obtenerParametros();
  return (
    <>
      <Encabezado titulo="Parámetros del sistema" descripcion="Datos de la institución, criterios contables, anticipación de alertas y textos de etiquetas" />
      <ApiForm url="/api/admin/parametros" method="PUT" textoBoton="Guardar parámetros">
        <div className="card card-body grid gap-4 md:grid-cols-2">
          {Object.entries(PARAMETROS_DEFECTO).map(([k, d]) => SELECTS[k]
            ? <CampoSelect key={k} name={k} label={d.descripcion} opciones={SELECTS[k]} vacio={false} defaultValue={p[k]} ayuda={k} />
            : <Campo key={k} name={k} label={d.descripcion} defaultValue={p[k]} maxLength={500} ayuda={k} type={k.endsWith("dias") ? "number" : "text"} />)}
        </div>
      </ApiForm>
      <p className="mt-3 text-xs text-slate-500">Los factores de corrección monetaria del SII se administran en Contabilidad › Factores; el sistema no incluye factores predefinidos.</p>
    </>
  );
}
