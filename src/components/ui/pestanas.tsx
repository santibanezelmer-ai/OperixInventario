import Link from "@/components/ui/enlace";
/** Pestañas basadas en enlaces (mantienen el estado en la URL). */
export function Pestanas({ items, activa }: { items: { clave: string; texto: string; href: string; contador?: number }[]; activa: string }) {
  return (
    <nav className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Secciones">
      {items.map((i) => (
        <Link key={i.clave} href={i.href} className={`-mb-px border-b-2 px-3.5 py-2.5 text-sm whitespace-nowrap ${i.clave === activa ? "border-marca-600 font-semibold text-marca-700" : "border-transparent text-slate-600 hover:text-slate-900"}`} aria-current={i.clave === activa ? "page" : undefined}>
          {i.texto}{i.contador ? <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{i.contador}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
