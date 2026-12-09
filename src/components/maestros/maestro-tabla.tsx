"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2, Search } from "lucide-react";
import { Modal } from "../ui/modal";
import { ApiForm, ApiButton } from "../ui/formularios";
import { Campo, CampoSelect, CampoArea, CampoCheck, type Opcion } from "../ui/campos";

interface CampoUI { name: string; label: string; type: string; required?: boolean; opciones?: Opcion[]; ayuda?: string; max?: number }
interface Fila { id: number; celdas: string[]; valores: Record<string, string | number | boolean | null> }

function Campos({ campos, valores }: { campos: CampoUI[]; valores?: Fila["valores"] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {campos.map((c) => {
        const v = valores?.[c.name];
        const comun = { name: c.name, label: c.label, required: c.required, ayuda: c.ayuda };
        if (c.type === "select") return <CampoSelect key={c.name} {...comun} opciones={c.opciones ?? []} defaultValue={v == null ? "" : String(v)} />;
        if (c.type === "textarea") return <CampoArea key={c.name} {...comun} className="sm:col-span-2" maxLength={c.max} defaultValue={(v as string) ?? ""} />;
        if (c.type === "checkbox") return <CampoCheck key={c.name} {...comun} defaultChecked={valores ? !!v : true} />;
        return <Campo key={c.name} {...comun} type={c.type} maxLength={c.max} defaultValue={v == null ? "" : String(v)} />;
      })}
    </div>
  );
}

export function MaestroTabla({ entidad, titulo, singular, puedeEditar, columnas, campos, filas, q, ocultos }: {
  entidad: string; titulo: string; singular: string; puedeEditar: boolean; columnas: string[]; campos: CampoUI[]; filas: Fila[]; q?: string; ocultos?: Record<string, string>;
}) {
  const [modal, setModal] = useState<null | { fila?: Fila }>(null);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h2 className="card-titulo">{titulo} <span className="font-normal text-slate-400">({filas.length})</span></h2>
        <div className="flex flex-wrap gap-2">
          <form className="relative">
            {Object.entries(ocultos ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
            <input name="q" defaultValue={q} className="input w-56 py-1.5 pl-8" placeholder="Buscar…" />
          </form>
          {puedeEditar && <button className="btn-primario" onClick={() => setModal({})}><Plus className="size-4" /> Nuevo</button>}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="tabla">
          <thead><tr>{columnas.map((c) => <th key={c}>{c}</th>)}{puedeEditar && <th className="w-24" />}</tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan={columnas.length + 1} className="py-10 text-center text-slate-500">Sin registros. {puedeEditar && "Use «Nuevo» para crear el primero."}</td></tr>}
            {filas.map((f) => (
              <tr key={f.id}>
                {f.celdas.map((c, i) => <td key={i} className={i === 0 ? "font-medium text-slate-900" : ""}>{c}</td>)}
                {puedeEditar && (
                  <td className="text-right whitespace-nowrap">
                    <button className="btn-fantasma btn-sm" onClick={() => setModal({ fila: f })} aria-label="Editar"><Pencil className="size-3.5" /></button>
                    <ApiButton url={`/api/maestros/${entidad}/${f.id}`} method="DELETE" className="btn-fantasma btn-sm text-red-600" confirmar={`¿Eliminar este ${singular}? Si tiene información asociada no podrá eliminarse.`}><Trash2 className="size-3.5" /></ApiButton>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal abierto={!!modal} onCerrar={() => setModal(null)} titulo={modal?.fila ? `Editar ${singular}` : `Nuevo ${singular}`}>
        {modal && (
          <ApiForm url={modal.fila ? `/api/maestros/${entidad}/${modal.fila.id}` : `/api/maestros/${entidad}`} method={modal.fila ? "PUT" : "POST"} alTerminar={() => setModal(null)}>
            <Campos campos={campos} valores={modal.fila?.valores} />
          </ApiForm>
        )}
      </Modal>
    </section>
  );
}
