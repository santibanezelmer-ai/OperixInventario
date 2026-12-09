// Campos de formulario reutilizables (sin estado: sirven en componentes servidor y cliente).
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

interface Base { label: string; ayuda?: string; className?: string }
export interface Opcion { value: string | number; label: string }

export function Campo({ label, ayuda, className, ...p }: Base & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="label">{label}{p.required && <span className="text-red-500"> *</span>}</span>
      <input className="input" {...p} />
      {ayuda && <span className="mt-1 block text-xs text-slate-500">{ayuda}</span>}
    </label>
  );
}

export function CampoSelect({ label, ayuda, className, opciones, vacio = "— Seleccione —", ...p }: Base & SelectHTMLAttributes<HTMLSelectElement> & { opciones: Opcion[]; vacio?: string | false }) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="label">{label}{p.required && <span className="text-red-500"> *</span>}</span>
      <select className="input" {...p}>
        {vacio !== false && <option value="">{vacio}</option>}
        {opciones.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {ayuda && <span className="mt-1 block text-xs text-slate-500">{ayuda}</span>}
    </label>
  );
}

export function CampoArea({ label, ayuda, className, ...p }: Base & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="label">{label}{p.required && <span className="text-red-500"> *</span>}</span>
      <textarea className="input min-h-20" {...p} />
      {ayuda && <span className="mt-1 block text-xs text-slate-500">{ayuda}</span>}
    </label>
  );
}

export function CampoCheck({ label, ayuda, className, ...p }: Base & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`flex items-start gap-2 py-1 ${className ?? ""}`}>
      <input type="checkbox" className="mt-0.5 size-4 rounded border-slate-300 text-marca-600" {...p} />
      <span className="text-sm text-slate-700">{label}{ayuda && <span className="block text-xs text-slate-500">{ayuda}</span>}</span>
    </label>
  );
}

export const Grid = ({ children, cols = 2 }: { children: React.ReactNode; cols?: 1 | 2 | 3 | 4 }) => (
  <div className={`grid grid-cols-1 gap-4 ${cols >= 2 ? "sm:grid-cols-2" : ""} ${cols >= 3 ? "lg:grid-cols-3" : ""} ${cols >= 4 ? "xl:grid-cols-4" : ""}`}>{children}</div>
);
