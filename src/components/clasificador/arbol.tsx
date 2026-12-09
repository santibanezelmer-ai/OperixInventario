"use client";
import { useMemo, useState } from "react";
import { ChevronRight, ChevronDown, Plus, Pencil, Trash2 } from "lucide-react";
import { Modal } from "../ui/modal";
import { ApiForm, ApiButton } from "../ui/formularios";
import { Campo, CampoSelect, CampoCheck, type Opcion } from "../ui/campos";

export interface NodoClasif {
  id: number; codigo: string; nombre: string; nivel: number; padreId: number | null; activa: boolean; depreciable: boolean;
  vidaUtilMeses: number | null; cuentaActivoId: number | null; cuentaDepAcumId: number | null; cuentaGastoDepId: number | null; activos: number;
}
const NIVELES = ["", "Grupo", "Clase", "Subclase", "Tipo de bien"];

export function ArbolClasificador({ nodos, cuentas, editable }: { nodos: NodoClasif[]; cuentas: Opcion[]; editable: boolean }) {
  const [abiertos, setAbiertos] = useState<Set<number>>(new Set(nodos.filter((n) => n.nivel === 1).map((n) => n.id)));
  const [modal, setModal] = useState<null | { padre?: NodoClasif; nodo?: NodoClasif }>(null);
  const hijos = useMemo(() => {
    const m = new Map<number | null, NodoClasif[]>();
    for (const n of nodos) m.set(n.padreId, [...(m.get(n.padreId) ?? []), n]);
    return m;
  }, [nodos]);
  const cuenta = (id: number | null) => cuentas.find((c) => c.value === id)?.label;
  const toggle = (id: number) => setAbiertos((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });

  const render = (padreId: number | null, prof: number): React.ReactNode =>
    (hijos.get(padreId) ?? []).map((n) => {
      const tieneHijos = (hijos.get(n.id) ?? []).length > 0;
      return (
        <li key={n.id}>
          <div className={`group flex flex-wrap items-center gap-2 border-b border-slate-100 py-2 pr-3 hover:bg-slate-50 ${!n.activa ? "opacity-50" : ""}`} style={{ paddingLeft: 12 + prof * 22 }}>
            <button onClick={() => toggle(n.id)} className={`size-5 text-slate-400 ${tieneHijos ? "" : "invisible"}`} aria-label="Expandir">{abiertos.has(n.id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button>
            <span className="font-mono text-xs text-slate-500">{n.codigo}</span>
            <span className="font-medium text-slate-800">{n.nombre}</span>
            <span className="badge bg-slate-100 text-slate-600">{NIVELES[n.nivel]}</span>
            {n.vidaUtilMeses && <span className="text-xs text-slate-500">{n.vidaUtilMeses} meses</span>}
            {n.cuentaActivoId && <span className="hidden text-xs text-slate-500 md:inline">Cta. {cuenta(n.cuentaActivoId)?.split(" — ")[0]}</span>}
            {n.nivel === 4 && <span className="text-xs text-marca-700">{n.activos} bien(es)</span>}
            {editable && (
              <span className="ml-auto flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                {n.nivel < 4 && <button className="btn-fantasma btn-sm" onClick={() => setModal({ padre: n })}><Plus className="size-3.5" /> {NIVELES[n.nivel + 1]}</button>}
                <button className="btn-fantasma btn-sm" onClick={() => setModal({ nodo: n })} aria-label="Editar"><Pencil className="size-3.5" /></button>
                <ApiButton url={`/api/clasificaciones/${n.id}`} method="DELETE" className="btn-fantasma btn-sm text-red-600" confirmar={`¿Eliminar ${n.codigo} ${n.nombre}?`}><Trash2 className="size-3.5" /></ApiButton>
              </span>
            )}
          </div>
          {tieneHijos && abiertos.has(n.id) && <ul>{render(n.id, prof + 1)}</ul>}
        </li>
      );
    });

  const n = modal?.nodo;
  const nivel = n ? n.nivel : modal?.padre ? modal.padre.nivel + 1 : 1;
  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <p className="text-sm text-slate-600">Niveles: Grupo › Clase › Subclase › Tipo de bien. Las cuentas y la vida útil se heredan del nivel superior si no se definen.</p>
        <div className="flex gap-2">
          <button className="btn-fantasma btn-sm" onClick={() => setAbiertos(new Set(nodos.map((x) => x.id)))}>Expandir todo</button>
          {editable && <button className="btn-primario" onClick={() => setModal({})}><Plus className="size-4" /> Nuevo grupo</button>}
        </div>
      </div>
      {nodos.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">El clasificador está vacío. {editable && "Cree el primer grupo de bienes."}</p> : <ul>{render(null, 0)}</ul>}
      <Modal abierto={!!modal} onCerrar={() => setModal(null)} titulo={n ? `Editar ${NIVELES[nivel].toLowerCase()}` : `Nuevo ${NIVELES[nivel].toLowerCase()}${modal?.padre ? ` en ${modal.padre.nombre}` : ""}`}>
        {modal && (
          <ApiForm url={n ? `/api/clasificaciones/${n.id}` : "/api/clasificaciones"} method={n ? "PUT" : "POST"} extra={n ? undefined : { padreId: modal.padre?.id ?? null }} alTerminar={() => setModal(null)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo name="codigo" label="Código" required maxLength={30} defaultValue={n?.codigo ?? (modal.padre ? `${modal.padre.codigo}.` : "")} />
              <Campo name="nombre" label="Nombre" required maxLength={150} defaultValue={n?.nombre} />
              <CampoSelect name="cuentaActivoId" label="Cuenta del activo" opciones={cuentas} defaultValue={n?.cuentaActivoId ?? ""} vacio="— Heredar —" />
              <CampoSelect name="cuentaDepAcumId" label="Cuenta depreciación acumulada" opciones={cuentas} defaultValue={n?.cuentaDepAcumId ?? ""} vacio="— Heredar —" />
              <CampoSelect name="cuentaGastoDepId" label="Cuenta gasto por depreciación" opciones={cuentas} defaultValue={n?.cuentaGastoDepId ?? ""} vacio="— Heredar —" />
              <Campo name="vidaUtilMeses" label="Vida útil por defecto (meses)" type="number" min={1} max={1200} defaultValue={n?.vidaUtilMeses ?? ""} ayuda="Según la normativa contable aplicable" />
              <CampoCheck name="depreciable" label="Depreciable" defaultChecked={n?.depreciable ?? true} />
              <CampoCheck name="activa" label="Activa" defaultChecked={n?.activa ?? true} />
            </div>
          </ApiForm>
        )}
      </Modal>
    </section>
  );
}
