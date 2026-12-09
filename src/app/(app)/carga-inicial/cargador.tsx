"use client";
import { useRef, useState } from "react";
import { FileSpreadsheet, Download, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";
import { fmtCLP, fmtNum, hoyISO } from "@/lib/format";

interface Validacion { filas: number; errores: { fila: number; mensaje: string }[]; resumen: Record<string, number | string> }
const ETQ: Record<string, string> = { bienes: "Bienes válidos", valorTotal: "Valor total", centros: "Centros de costo", lineas: "Líneas válidas", productosNuevos: "Productos nuevos", bodegas: "Bodegas" };

export function Cargador({ tipo, titulo, descripcion, conFecha }: { tipo: "bienes" | "existencias"; titulo: string; descripcion: string; conFecha?: boolean }) {
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [fecha, setFecha] = useState(hoyISO());
  const [val, setVal] = useState<Validacion | null>(null);
  const [cargando, setCargando] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);

  const enviar = async (accion: "validar" | "confirmar", f = archivo) => {
    if (!f) return;
    const fd = new FormData(); fd.set("archivo", f); fd.set("accion", accion); if (conFecha) fd.set("fecha", fecha);
    setCargando(true); setHecho(null);
    try {
      if (accion === "validar") setVal(await llamarApi<Validacion>(`/api/carga-inicial/${tipo}`, { form: fd }));
      else { const r = await llamarApi<{ mensaje: string }>(`/api/carga-inicial/${tipo}`, { form: fd }); toast("exito", r.mensaje); setHecho(r.mensaje); setVal(null); setArchivo(null); if (ref.current) ref.current.value = ""; }
    } catch (e) { toast("error", (e as Error).message); if (accion === "validar") setVal(null); }
    finally { setCargando(false); }
  };

  return (
    <section className="card">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="font-semibold">{titulo}</h2>
        <p className="mt-1 text-sm text-slate-600">{descripcion}</p>
      </div>
      <div className="card-body space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>Descargue la plantilla (incluye instrucciones y las listas de códigos vigentes).</li>
          <li>Complete la hoja principal y guárdela como .xlsx.</li>
          <li>Valide el archivo; si no hay errores, confirme la carga.</li>
        </ol>
        <div className="flex flex-wrap items-end gap-2">
          <a className="btn-secundario" href={`/api/carga-inicial/${tipo}/plantilla`}><Download className="size-4" /> Plantilla</a>
          {conFecha && <label className="text-sm"><span className="label">Fecha de la carga</span><input type="date" className="input" value={fecha} onChange={(e) => { setFecha(e.target.value); setVal(null); }} /></label>}
          <input ref={ref} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; setArchivo(f); setVal(null); if (f) enviar("validar", f); }} />
          <button className="btn-primario" disabled={cargando} onClick={() => ref.current?.click()}>{cargando ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />} Seleccionar y validar</button>
        </div>
        {archivo && <p className="text-xs text-slate-500">{archivo.name}</p>}
        {hecho && <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-800"><CheckCircle2 className="size-4" /> {hecho}</p>}
        {val && (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div><dt className="text-slate-500">Filas leídas</dt><dd className="font-semibold">{fmtNum(val.filas)}</dd></div>
              {Object.entries(val.resumen).map(([k, v]) => <div key={k}><dt className="text-slate-500">{ETQ[k] ?? k}</dt><dd className="font-semibold">{k === "valorTotal" ? fmtCLP(Number(v)) : fmtNum(Number(v))}</dd></div>)}
            </dl>
            {val.errores.length ? (
              <div className="rounded-lg border border-red-200">
                <p className="flex items-center gap-2 bg-red-50 px-4 py-2 text-sm font-medium text-red-800"><AlertTriangle className="size-4" /> {val.errores.length} error(es): corrija el archivo y vuelva a validarlo. No se grabó ninguna fila.</p>
                <div className="max-h-72 overflow-y-auto"><table className="tabla"><thead><tr><th>Fila</th><th>Error</th></tr></thead>
                  <tbody>{val.errores.slice(0, 500).map((e, i) => <tr key={i}><td>{e.fila || "—"}</td><td>{e.mensaje}</td></tr>)}</tbody></table></div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-4 py-3">
                <p className="text-sm text-emerald-800">Archivo válido. La carga se registra completa en una sola operación.</p>
                <button className="btn-primario" disabled={cargando} onClick={() => enviar("confirmar")}>{cargando && <Loader2 className="size-4 animate-spin" />} Confirmar carga</button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
