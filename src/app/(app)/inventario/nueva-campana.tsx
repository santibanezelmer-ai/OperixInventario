"use client";
import { ModalForm } from "@/components/ui/formularios";
import { Campo, CampoArea } from "@/components/ui/campos";
import { hoyISO } from "@/lib/format";

export function NuevaCampana({ centros }: { centros: { value: number; label: string }[] }) {
  return (
    <ModalForm boton="Nueva campaña" titulo="Nueva campaña de inventario" url="/api/inventario" exito="redirect:id:/inventario/:id">
      <Campo name="nombre" label="Nombre" required maxLength={200} placeholder="Ej.: Inventario anual 2026" />
      <Campo name="fechaInicio" label="Fecha de inicio" type="date" required defaultValue={hoyISO()} />
      <fieldset>
        <span className="label">Centros de costo incluidos *</span>
        <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
          {centros.map((c) => <label key={c.value} className="flex items-center gap-2 text-sm"><input type="checkbox" name="centroIds[]" value={c.value} className="size-4" /> {c.label}</label>)}
          {centros.length === 0 && <p className="text-sm text-slate-500">No hay centros de costo disponibles.</p>}
        </div>
      </fieldset>
      <CampoArea name="descripcion" label="Instrucciones / descripción" maxLength={1000} />
    </ModalForm>
  );
}
