"use client";
import { ApiForm } from "@/components/ui/formularios";
import { Campo, CampoCheck } from "@/components/ui/campos";
import { PERMISOS } from "@/lib/permisos";

const MODULOS: Record<string, string> = { dashboard: "Panel", seguridad: "Seguridad", activos: "Bienes", clasificador: "Clasificador", movimientos: "Movimientos y bajas", contabilidad: "Contabilidad", inventario: "Inventario físico", bodegas: "Bodegas", compras: "Compras", prestamos: "Préstamos", mantenciones: "Mantenciones", solicitudes: "Solicitudes y consultas", reportes: "Informes", administracion: "Administración" };

export function MatrizPermisos({ id, nombre, descripcion, permisos, bloqueado }: { id: number; nombre: string; descripcion: string | null; permisos: string[]; bloqueado: boolean }) {
  const grupos = Object.entries(PERMISOS).reduce<Record<string, [string, string][]>>((g, [cod, [mod, desc]]) => { (g[mod] ??= []).push([cod, desc]); return g; }, {});
  return (
    <ApiForm url={`/api/admin/roles/${id}`} method="PUT" textoBoton="Guardar rol y permisos">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo name="nombre" label="Nombre" required maxLength={100} defaultValue={nombre} />
        <Campo name="descripcion" label="Descripción" maxLength={300} defaultValue={descripcion ?? ""} />
      </div>
      {bloqueado && <p className="text-sm text-amber-700">El rol Administrador mantiene siempre todos los permisos.</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Object.entries(grupos).map(([mod, ps]) => (
          <fieldset key={mod} className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold">{MODULOS[mod] ?? mod}</legend>
            {ps.map(([cod, desc]) => (
              <span key={cod} className={bloqueado ? "pointer-events-none opacity-70" : ""}>
                <CampoCheck name="permisos[]" value={cod} label={desc} ayuda={cod} defaultChecked={bloqueado || permisos.includes(cod)} readOnly={bloqueado} />
              </span>
            ))}
          </fieldset>
        ))}
      </div>
    </ApiForm>
  );
}
