"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ApiForm } from "@/components/ui/formularios";
import { CampoSelect, CampoArea, type Opcion } from "@/components/ui/campos";
import { fmtNum } from "@/lib/format";

export function FormSolicitud({ centros, bodegas, productos, stock }: { centros: Opcion[]; bodegas: Opcion[]; productos: (Opcion & { unidad: string })[]; stock: Record<string, number> }) {
  const [bodega, setBodega] = useState("");
  const [filas, setFilas] = useState([{ k: 1, p: "" }]);
  return (
    <ApiForm url="/api/solicitudes" exito="redirect:id:/solicitudes/:id" textoBoton="Enviar solicitud">
      <div className="card card-body grid gap-4 sm:grid-cols-2">
        <CampoSelect name="centroCostoId" label="Centro solicitante" required opciones={centros} defaultValue={centros.length === 1 ? centros[0].value : ""} />
        <CampoSelect name="bodegaId" label="Bodega" required opciones={bodegas} value={bodega} onChange={(e) => setBodega(e.target.value)} />
        <CampoArea name="observacion" label="Observación / uso" maxLength={1000} className="sm:col-span-2" />
      </div>
      <div className="card">
        <table className="tabla">
          <thead><tr><th>Producto</th><th className="w-40">Cantidad</th><th className="w-40 text-right">Disponible</th><th className="w-10" /></tr></thead>
          <tbody>{filas.map((f, i) => {
            const prod = productos.find((p) => String(p.value) === f.p);
            const disp = bodega && f.p ? stock[`${bodega}-${f.p}`] ?? 0 : null;
            return (
              <tr key={f.k}>
                <td><select className="input" name={`items.${i}.productoId`} value={f.p} onChange={(e) => setFilas(filas.map((x) => (x.k === f.k ? { ...x, p: e.target.value } : x)))}><option value="">— Seleccione —</option>{productos.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></td>
                <td><div className="flex items-center gap-2"><input className="input" type="number" name={`items.${i}.cantidad`} min={0.001} step="any" required={!!f.p} />{prod && <span className="text-xs text-slate-500">{prod.unidad}</span>}</div></td>
                <td className={`text-right text-sm ${disp === 0 ? "text-red-600" : ""}`}>{disp == null ? "—" : fmtNum(disp)}</td>
                <td>{filas.length > 1 && <button type="button" className="btn-fantasma btn-sm" aria-label="Quitar" onClick={() => setFilas(filas.filter((x) => x.k !== f.k))}><Trash2 className="size-4" /></button>}</td>
              </tr>
            );
          })}</tbody>
        </table>
        <div className="p-3"><button type="button" className="btn-secundario btn-sm" onClick={() => setFilas([...filas, { k: Date.now(), p: "" }])}><Plus className="size-4" /> Agregar producto</button></div>
      </div>
    </ApiForm>
  );
}
