"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { ApiForm } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoArea, CampoCheck, type Opcion } from "@/components/ui/campos";

export interface ProductoUI { id: number; codigo: string; nombre: string; descripcion: string | null; familiaId: number; unidad: string; stockMinimo: number; activo: boolean; barras: { codigo: string; proveedorId: number | null }[] }

export function ProductoModal({ producto, familias, proveedores }: { producto?: ProductoUI; familias: Opcion[]; proveedores: Opcion[] }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      {producto ? <button className="btn-fantasma btn-sm" onClick={() => setAbierto(true)} aria-label="Editar"><Pencil className="size-3.5" /></button>
        : <button className="btn-primario" onClick={() => setAbierto(true)}><Plus className="size-4" /> Nuevo producto</button>}
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo={producto ? `Editar ${producto.codigo}` : "Nuevo producto fungible"}>
        <ApiForm url={producto ? `/api/productos/${producto.id}` : "/api/productos"} method={producto ? "PUT" : "POST"} alTerminar={() => setAbierto(false)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo name="codigo" label="Código interno" required maxLength={40} defaultValue={producto?.codigo} />
            <Campo name="nombre" label="Nombre" required maxLength={200} defaultValue={producto?.nombre} />
            <CampoSelect name="familiaId" label="Familia" required opciones={familias} defaultValue={producto?.familiaId ?? ""} />
            <Campo name="unidad" label="Unidad de medida" required maxLength={20} defaultValue={producto?.unidad ?? "UN"} ayuda="UN, CAJA, RESMA, LT, KG…" />
            <Campo name="stockMinimo" label="Stock mínimo general" type="number" min={0} step="any" defaultValue={producto?.stockMinimo ?? 0} />
            <CampoCheck name="activo" label="Activo" defaultChecked={producto?.activo ?? true} />
            <CampoArea name="descripcion" label="Descripción" maxLength={500} defaultValue={producto?.descripcion ?? ""} className="sm:col-span-2" />
          </div>
          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold text-slate-600 uppercase">Códigos de barras de proveedores (hasta 3)</legend>
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-2">
                  <input name="barras[]" className="input" placeholder={`Código de barras ${i + 1}`} maxLength={60} defaultValue={producto?.barras[i]?.codigo ?? ""} aria-label={`Código de barras ${i + 1}`} />
                  <select name="barrasProveedor[]" className="input" defaultValue={producto?.barras[i]?.proveedorId ?? ""} aria-label={`Proveedor del código ${i + 1}`}><option value="">Proveedor (opcional)</option>{proveedores.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
                </div>
              ))}
            </div>
          </fieldset>
        </ApiForm>
      </Modal>
    </>
  );
}
