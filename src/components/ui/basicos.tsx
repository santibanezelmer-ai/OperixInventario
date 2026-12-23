import Link from "@/components/ui/enlace";
import { Inbox } from "lucide-react";
import { etiqueta } from "@/lib/format";

const COLORES: Record<string, string> = {
  verde: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  rojo: "bg-red-50 text-red-700 ring-1 ring-red-200",
  ambar: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  azul: "bg-marca-50 text-marca-700 ring-1 ring-marca-200",
  gris: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
  violeta: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
};
const COLOR_ESTADO: Record<string, keyof typeof COLORES> = {
  VIGENTE: "verde", BUENO: "verde", APROBADA: "verde", APROBADO: "verde", ENTREGADA: "verde", COMPLETADA: "verde",
  DEVUELTO: "verde", ENCONTRADO: "verde", CONFIRMADO: "verde", PROCESADO: "verde", RESPONDIDA: "verde", CERRADO: "gris",
  EN_PRESTAMO: "violeta", ENTREGADO: "violeta", EN_CURSO: "azul", EN_MANTENCION: "ambar", REGULAR: "ambar",
  PENDIENTE: "ambar", SOLICITADO: "ambar", PROGRAMADA: "azul", PLANIFICADA: "gris", ABIERTA: "azul", ENTREGA_PARCIAL: "ambar",
  BAJA_SOLICITADA: "ambar", DADO_DE_BAJA: "rojo", MALO: "rojo", RECHAZADA: "rojo", RECHAZADO: "rojo",
  ANULADA: "gris", ANULADO: "gris", CERRADA: "gris", NO_REGISTRADO: "rojo", FUERA_DE_ALCANCE: "ambar", REPETIDO: "gris",
  REABIERTO: "ambar", ATRASADO: "rojo",
};

export function Badge({ valor, color, children }: { valor?: string | null; color?: keyof typeof COLORES; children?: React.ReactNode }) {
  const c = color ?? (valor ? COLOR_ESTADO[valor] : undefined) ?? "gris";
  return <span className={`badge ${COLORES[c]}`}>{children ?? etiqueta(valor)}</span>;
}

export function Vacio({ texto = "No hay registros para mostrar", children }: { texto?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-slate-500">
      <Inbox className="size-8 text-slate-300" />
      <p className="text-sm">{texto}</p>
      {children}
    </div>
  );
}

export function Tarjeta({ titulo, acciones, children, className, sinPadding }: { titulo?: React.ReactNode; acciones?: React.ReactNode; children: React.ReactNode; className?: string; sinPadding?: boolean }) {
  return (
    <section className={`card ${className ?? ""}`}>
      {(titulo || acciones) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="card-titulo">{titulo}</h2>
          <div className="flex flex-wrap gap-2">{acciones}</div>
        </div>
      )}
      <div className={sinPadding ? "" : "card-body"}>{children}</div>
    </section>
  );
}

export function TablaContenedor({ children }: { children: React.ReactNode }) {
  return <div className="-mx-px overflow-x-auto">{children}</div>;
}

/** Paginación con enlaces que preservan los filtros actuales. */
export function Paginacion({ total, pagina, porPagina, params }: { total: number; pagina: number; porPagina: number; params: Record<string, string | undefined> }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "pagina") sp.set(k, v);
    sp.set("pagina", String(p));
    return `?${sp.toString()}`;
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
      <span>{total.toLocaleString("es-CL")} registro{total === 1 ? "" : "s"} · página {pagina} de {paginas}</span>
      <div className="flex gap-1">
        {pagina > 1 ? <Link className="btn-secundario btn-sm" href={href(pagina - 1)}>Anterior</Link> : <span className="btn-secundario btn-sm opacity-40">Anterior</span>}
        {pagina < paginas ? <Link className="btn-secundario btn-sm" href={href(pagina + 1)}>Siguiente</Link> : <span className="btn-secundario btn-sm opacity-40">Siguiente</span>}
      </div>
    </div>
  );
}

export function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-800">{children ?? "—"}</dd>
    </div>
  );
}

export function Kpi({ titulo, valor, detalle, icono, tono = "azul", href }: { titulo: string; valor: React.ReactNode; detalle?: React.ReactNode; icono?: React.ReactNode; tono?: "azul" | "verde" | "rojo" | "ambar" | "violeta" | "gris"; href?: string }) {
  const tonos = { azul: "bg-marca-50 text-marca-700", verde: "bg-emerald-50 text-emerald-700", rojo: "bg-red-50 text-red-700", ambar: "bg-amber-50 text-amber-700", violeta: "bg-violet-50 text-violet-700", gris: "bg-slate-100 text-slate-600" };
  const contenido = (
    <div className="card card-body flex h-full items-start gap-3 transition-shadow hover:shadow-md">
      {icono && <div className={`rounded-lg p-2.5 ${tonos[tono]}`}>{icono}</div>}
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{titulo}</p>
        <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{valor}</p>
        {detalle && <p className="mt-0.5 text-xs text-slate-500">{detalle}</p>}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block">{contenido}</Link> : contenido;
}
