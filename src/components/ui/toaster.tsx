"use client";
import { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

type Tipo = "exito" | "error" | "info";
interface Toast { id: number; tipo: Tipo; texto: string }
const Ctx = createContext<(tipo: Tipo, texto: string) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function Toaster({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((tipo: Tipo, texto: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tipo, texto }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tipo === "error" ? 8000 : 4000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} role="status" className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3 text-sm shadow-lg ${t.tipo === "exito" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : t.tipo === "error" ? "border-red-200 bg-red-50 text-red-900" : "border-marca-200 bg-white text-slate-800"}`}>
            {t.tipo === "exito" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : t.tipo === "error" ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0" />}
            <p className="flex-1">{t.texto}</p>
            <button onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))} aria-label="Cerrar"><X className="size-4 opacity-60" /></button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
