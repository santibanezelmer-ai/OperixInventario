"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ModalForm } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoArea, type Opcion } from "@/components/ui/campos";
import { hoyISO } from "@/lib/format";

const TIPOS = ["FACTURA", "FACTURA_EXENTA", "GUIA_DESPACHO", "ORDEN_COMPRA", "BOLETA", "RESOLUCION", "DONACION", "OTRO"].map((t) => ({ value: t, label: t.replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) }));

function Lineas() {
  const [n, setN] = useState(1);
  return (
    <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-xs font-semibold text-slate-600 uppercase">Detalle (líneas)</legend>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="grid grid-cols-[1fr_90px_120px] gap-2">
          <input name={`lineas.${i}.descripcion`} className="input" placeholder="Descripción" maxLength={500} aria-label="Descripción" />
          <input name={`lineas.${i}.cantidad`} type="number" step="any" min="0" className="input" placeholder="Cant." aria-label="Cantidad" />
          <input name={`lineas.${i}.precioUnitario`} type="number" step="any" min="0" className="input" placeholder="Precio unit." aria-label="Precio unitario" />
        </div>
      ))}
      <div className="flex gap-2">
        <button type="button" className="btn-fantasma btn-sm" onClick={() => setN((x) => Math.min(x + 1, 50))}><Plus className="size-3.5" /> Línea</button>
        {n > 1 && <button type="button" className="btn-fantasma btn-sm" onClick={() => setN((x) => x - 1)}><Trash2 className="size-3.5" /> Quitar</button>}
      </div>
    </fieldset>
  );
}

export function NuevoDocumento({ proveedores }: { proveedores: Opcion[] }) {
  return (
    <ModalForm boton={<><Plus className="size-4" /> Documento manual</>} titulo="Registrar documento de adquisición" url="/api/compras/documentos" exito="redirect:id:/compras/documentos/:id" ancho="max-w-3xl">
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoSelect name="tipo" label="Tipo" required opciones={TIPOS} vacio={false} />
        <Campo name="numero" label="Número / folio" required maxLength={40} />
        <Campo name="fecha" label="Fecha" type="date" required defaultValue={hoyISO()} />
        <CampoSelect name="proveedorId" label="Proveedor" opciones={proveedores} className="sm:col-span-2" />
        <Campo name="ordenCompra" label="Orden de compra" maxLength={60} />
        <Campo name="montoNeto" label="Neto" type="number" min={0} step="any" defaultValue={0} />
        <Campo name="iva" label="IVA" type="number" min={0} step="any" defaultValue={0} />
        <Campo name="montoTotal" label="Total" type="number" min={0} step="any" defaultValue={0} />
      </div>
      <Lineas />
      <CampoArea name="observacion" label="Observación" maxLength={500} />
    </ModalForm>
  );
}
