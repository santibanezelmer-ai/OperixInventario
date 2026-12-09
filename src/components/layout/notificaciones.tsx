"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { llamarApi } from "../ui/api-client";
import { fmtFechaHora } from "@/lib/format";

interface N { id: number; titulo: string; mensaje: string; enlace: string | null; leida: boolean; createdAt: string }

export function Notificaciones() {
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<{ items: N[]; noLeidas: number }>({ items: [], noLeidas: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const cargar = useCallback(() => llamarApi<{ items: N[]; noLeidas: number }>("/api/notificaciones").then(setDatos).catch(() => {}), []);
  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 60_000);
    const fuera = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAbierto(false);
    document.addEventListener("mousedown", fuera);
    return () => { clearInterval(t); document.removeEventListener("mousedown", fuera); };
  }, [cargar]);
  const marcar = async (id?: number) => { await llamarApi("/api/notificaciones", { method: "POST", body: id ? { id } : { todas: true } }); cargar(); };

  return (
    <div className="relative" ref={ref}>
      <button className="btn-fantasma relative" onClick={() => setAbierto((x) => !x)} aria-label={`Notificaciones (${datos.noLeidas} sin leer)`}>
        <Bell className="size-5" />
        {datos.noLeidas > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{datos.noLeidas > 99 ? "99+" : datos.noLeidas}</span>}
      </button>
      {abierto && (
        <div className="absolute right-0 mt-2 w-[min(92vw,380px)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold">Notificaciones y alertas</p>
            {datos.noLeidas > 0 && <button className="btn-fantasma btn-sm" onClick={() => marcar()}><CheckCheck className="size-3.5" /> Marcar todas</button>}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {datos.items.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">Sin notificaciones</li>}
            {datos.items.map((n) => (
              <li key={n.id} className={n.leida ? "" : "bg-marca-50/50"}>
                <Link href={n.enlace || "/notificaciones"} onClick={() => { if (!n.leida) marcar(n.id); setAbierto(false); }} className="block px-4 py-3 hover:bg-slate-50">
                  <p className="text-sm font-medium text-slate-800">{n.titulo}</p>
                  <p className="text-xs text-slate-600">{n.mensaje}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{fmtFechaHora(n.createdAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/notificaciones" onClick={() => setAbierto(false)} className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm link">Ver todas</Link>
        </div>
      )}
    </div>
  );
}
