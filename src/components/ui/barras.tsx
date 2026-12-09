/** Gráfico de barras horizontales accesible (sin dependencias). */
export function Barras({ datos, formato = (v: number) => v.toLocaleString("es-CL"), vacio = "Sin datos" }: {
  datos: { etiqueta: string; valor: number; detalle?: string }[]; formato?: (v: number) => string; vacio?: string;
}) {
  if (!datos.length) return <p className="py-6 text-center text-sm text-slate-500">{vacio}</p>;
  const max = Math.max(...datos.map((d) => d.valor), 1);
  return (
    <ul className="space-y-2.5" role="list">
      {datos.map((d) => (
        <li key={d.etiqueta}>
          <div className="mb-1 flex justify-between gap-2 text-xs">
            <span className="truncate text-slate-700" title={d.etiqueta}>{d.etiqueta}</span>
            <span className="shrink-0 font-medium text-slate-900 tabular-nums">{formato(d.valor)}{d.detalle && <span className="ml-1 font-normal text-slate-500">{d.detalle}</span>}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100" aria-hidden><div className="h-2 rounded-full bg-marca-500" style={{ width: `${Math.max(2, (d.valor / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
