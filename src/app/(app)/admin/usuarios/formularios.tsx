"use client";
import { Plus } from "lucide-react";
import { ModalForm } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoCheck, type Opcion } from "@/components/ui/campos";

export interface ValoresUsuario { nombre: string; email: string; rut: string | null; rolId: number; activo: boolean; centros: number[] }

export function FormUsuario({ roles, centros, id, valores }: { roles: Opcion[]; centros: Opcion[]; id?: number; valores?: ValoresUsuario }) {
  return (
    <ModalForm boton={id ? "Editar" : <><Plus className="size-4" /> Nuevo usuario</>} claseBoton={id ? "btn-secundario btn-sm" : "btn-primario"} titulo={id ? `Editar ${valores?.nombre}` : "Nuevo usuario"}
      url={id ? `/api/admin/usuarios/${id}` : "/api/admin/usuarios"} method={id ? "PUT" : "POST"} ancho="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo name="nombre" label="Nombre completo" required maxLength={150} defaultValue={valores?.nombre} />
        <Campo name="rut" label="RUT" maxLength={12} defaultValue={valores?.rut ?? ""} placeholder="12.345.678-9" />
        <Campo name="email" label="Correo electrónico (usuario)" type="email" required maxLength={150} defaultValue={valores?.email} />
        <CampoSelect name="rolId" label="Rol" required opciones={roles} defaultValue={valores?.rolId ?? ""} />
        {!id && <Campo name="clave" label="Contraseña inicial" type="password" required autoComplete="new-password" ayuda="Mín. 10 caracteres con mayúsculas, minúsculas y números. Se exigirá cambiarla." />}
        <CampoCheck name="activo" label="Usuario activo" defaultChecked={valores?.activo ?? true} />
      </div>
      <fieldset>
        <legend className="label">Centros de costo con acceso</legend>
        <p className="mb-2 text-xs text-slate-500">Si el rol tiene «Acceso a todos los centros», esta selección no se aplica.</p>
        <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
          {centros.map((c) => <CampoCheck key={c.value} name="centros[]" value={c.value} label={c.label} defaultChecked={valores?.centros.includes(Number(c.value))} />)}
          {centros.length === 0 && <p className="text-sm text-slate-500">No hay centros de costo. Créelos en Administración › Datos maestros.</p>}
        </div>
      </fieldset>
    </ModalForm>
  );
}
