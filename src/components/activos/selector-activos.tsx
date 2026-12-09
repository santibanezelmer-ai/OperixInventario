"use client";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { llamarApi } from "../ui/api-client";

interface A { id: number; codigo: string; descripcion: string; situacion: string; centroCosto: { nombre: string } }

/** Selector de bienes con búsqueda incremental. Envía `nombre[]` (o `nombre` si es único). */
export function SelectorActivos({ nombre = "activoIds", multiple = true, inicial = [], soloPrestables = false, label = "Bienes" }: {
  nombre?: string; multiple?: boolean; inicial?: number[]; soloPrestables?: boolean; label?: string;
}) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<A[]>([]);
  const [sel, setSel] = useState<A[]>([]);
  useEffect(() => {
    if (inicial.length) llamarApi<{ items: A[] }>(`/api/activos/lista?ids=${inicial.join(",")}`).then((r) => setSel(r.items)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => llamarApi<{ items: A[] }>(`/api/activos/lista?q=${encodeURIComponent(q)}${soloPrestables ? "&prestable=1" : ""}`).then((r) => setRes(r.items)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q, soloPrestables]);
  const agregar = (a: A) => { setSel((s) => (multiple ? (s.some((x) => x.id === a.id) ? s : [...s, a]) : [a])); setQ(""); setRes([]); };

  return (
    <div>
      <span className="label">{label} <span className="text-red-500">*</span></span>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9" placeholder="Buscar por código, descripción o serie (mín. 2 caracteres)" />
        {res.length > 0 && (
          <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
            {res.map((a) => (
              <li key={a.id}><button type="button" onClick={() => agregar(a)} className="w-full px-3 py-2 text-left text-sm hover:bg-marca-50">
                <span className="font-mono text-xs text-marca-700">{a.codigo}</span> {a.descripcion}<span className="block text-xs text-slate-500">{a.centroCosto.nombre} · {a.situacion.replaceAll("_", " ").toLowerCase()}</span>
              </button></li>
            ))}
          </ul>
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {sel.map((a) => (
          <li key={a.id} className="flex items-center gap-1.5 rounded-lg bg-marca-50 px-2.5 py-1 text-xs text-marca-900 ring-1 ring-marca-200">
            <input type="hidden" name={multiple ? `${nombre}[]` : nombre} value={a.id} />
            <span className="font-mono">{a.codigo}</span> <span className="max-w-48 truncate">{a.descripcion}</span>
            <button type="button" onClick={() => setSel((s) => s.filter((x) => x.id !== a.id))} aria-label="Quitar"><X className="size-3.5" /></button>
          </li>
        ))}
        {sel.length === 0 && <li className="text-xs text-slate-500">Ningún bien seleccionado</li>}
      </ul>
    </div>
  );
}
