"use client";
import { useEffect } from "react";
import { X } from "lucide-react";

export function Modal({ abierto, onCerrar, titulo, children, ancho = "max-w-2xl" }: {
  abierto: boolean; onCerrar: () => void; titulo: string; children: React.ReactNode; ancho?: string;
}) {
  useEffect(() => {
    if (!abierto) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    document.addEventListener("keydown", f);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", f); document.body.style.overflow = ""; };
  }, [abierto, onCerrar]);
  if (!abierto) return null;
  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`flex max-h-[92vh] w-full ${ancho} flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
          <button onClick={onCerrar} className="btn-fantasma btn-sm" aria-label="Cerrar"><X className="size-4" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
