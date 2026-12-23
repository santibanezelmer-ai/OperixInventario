"use client";
import Link from "@/components/ui/enlace";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { llamarApi } from "../ui/api-client";
import { fmtFechaHora } from "@/lib/format";
import { Sondeo } from "@/lib/sondeo";

interface N { id: number; titulo: string; mensaje: string; enlace: string | null; leida: boolean; createdAt: string }

const MIN = 60_000;

export function Notificaciones() {
  const [abierto, setAbierto] = useState(false);
  const [items, setItems] = useState<N[] | null>(null);
  const [noLeidas, setNoLeidas] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const canal = useRef<BroadcastChannel | null>(null);

  // El número se comparte con las demás pestañas para que no repitan la consulta.
  const publicar = useCallback((n: number) => { setNoLeidas(n); canal.current?.postMessage(n); }, []);
  const cargar = useCallback(async () => {
    const d = await llamarApi<{ items: N[]; noLeidas: number }>("/api/notificaciones");
    setItems(d.items); publicar(d.noLeidas);
  }, [publicar]);

  useEffect(() => {
    const sondeo = new Sondeo({
      consultar: async () => publicar((await llamarApi<{ noLeidas: number }>("/api/notificaciones?resumen=1")).noLeidas),
      visible: () => document.visibilityState === "visible",
      intervalo: 5 * MIN, inactividad: 10 * MIN, esperaMaxima: 30 * MIN,
    });
    const c = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("operix-notificaciones");
    canal.current = c;
    if (c) c.onmessage = (e: MessageEvent<number>) => { setNoLeidas(e.data); sondeo.recibido(); };
    const fuera = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAbierto(false);
    document.addEventListener("mousedown", fuera);
    document.addEventListener("visibilitychange", sondeo.volver);
    const gestos = ["pointerdown", "keydown", "wheel"] as const;
    gestos.forEach((g) => document.addEventListener(g, sondeo.actividad, { passive: true }));
    sondeo.revisar();
    return () => {
      sondeo.detener(); c?.close(); canal.current = null;
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("visibilitychange", sondeo.volver);
      gestos.forEach((g) => document.removeEventListener(g, sondeo.actividad));
    };
  }, [publicar]);

  const alternar = () => { if (!abierto) cargar().catch(() => setItems((x) => x ?? [])); setAbierto(!abierto); };
  const marcar = async (id?: number) => { await llamarApi("/api/notificaciones", { method: "POST", body: id ? { id } : { todas: true } }); await cargar(); };

  return (
    <div className="relative" ref={ref}>
      <button className="btn-fantasma relative" onClick={alternar} aria-label={`Notificaciones (${noLeidas} sin leer)`}>
        <Bell className="size-5" />
        {noLeidas > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{noLeidas > 99 ? "99+" : noLeidas}</span>}
      </button>
      {abierto && (
        <div className="absolute right-0 mt-2 w-[min(92vw,380px)] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold">Notificaciones y alertas</p>
            {noLeidas > 0 && <button className="btn-fantasma btn-sm" onClick={() => marcar()}><CheckCheck className="size-3.5" /> Marcar todas</button>}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {!items?.length && <li className="px-4 py-8 text-center text-sm text-slate-500">{items ? "Sin notificaciones" : "Cargando…"}</li>}
            {items?.map((n) => (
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
