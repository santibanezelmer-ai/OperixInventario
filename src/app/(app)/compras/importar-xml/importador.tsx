"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, AlertTriangle } from "lucide-react";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";
import { fmtCLP, fmtFecha, fmtNum, etiqueta } from "@/lib/format";

interface Doc { tipo: string; tipoDte: number; folio: string; fecha: string; emisor: { rut: string; razonSocial: string }; montoNeto: number; iva: number; montoTotal: number; ordenCompra: string | null; proveedorExiste: boolean; duplicado: number | null; lineas: { numeroLinea: number; descripcion: string; cantidad: number; unidad: string | null; precioUnitario: number; montoTotal: number }[] }

export function Importador() {
  const router = useRouter();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [prev, setPrev] = useState<{ documentos: Doc[]; avisos: string[] } | null>(null);
  const [cargando, setCargando] = useState(false);

  const enviar = async (accion: "previsualizar" | "confirmar", f = archivo) => {
    if (!f) return;
    const fd = new FormData(); fd.set("archivo", f); fd.set("accion", accion);
    setCargando(true);
    try {
      if (accion === "previsualizar") setPrev(await llamarApi("/api/compras/xml", { form: fd }));
      else { const r = await llamarApi<{ id: number; mensaje: string }>("/api/compras/xml", { form: fd }); toast("exito", r.mensaje); router.push(`/compras/documentos/${r.id}`); }
    } catch (e) { toast("error", (e as Error).message); if (accion === "previsualizar") setPrev(null); }
    finally { setCargando(false); }
  };

  return (
    <div className="space-y-4">
      <div className="card card-body flex flex-col items-center gap-3 border-2 border-dashed border-slate-300 py-10 text-center">
        <FileUp className="size-8 text-slate-400" />
        <p className="text-sm text-slate-600">Seleccione el archivo XML del documento tributario electrónico (factura, factura exenta o guía de despacho) recibido del proveedor.</p>
        <input ref={ref} type="file" accept=".xml,text/xml,application/xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; setArchivo(f); setPrev(null); if (f) enviar("previsualizar", f); }} />
        <button className="btn-primario" onClick={() => ref.current?.click()} disabled={cargando}>{cargando ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />} Seleccionar XML</button>
        {archivo && <p className="text-xs text-slate-500">{archivo.name}</p>}
      </div>
      {prev?.avisos.map((a) => <p key={a} className="flex items-center gap-2 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800"><AlertTriangle className="size-4" /> {a}</p>)}
      {prev?.documentos.map((d) => (
        <section key={`${d.tipoDte}-${d.folio}`} className="card">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-3">
            <div><h2 className="font-semibold">{etiqueta(d.tipo)} N° {d.folio} <span className="font-normal text-slate-500">(DTE {d.tipoDte})</span></h2>
              <p className="text-sm text-slate-600">{d.emisor.razonSocial} · {d.emisor.rut} {!d.proveedorExiste && <span className="badge bg-marca-50 text-marca-700">Proveedor nuevo</span>}</p>
              <p className="text-xs text-slate-500">Emitida el {fmtFecha(d.fecha)}{d.ordenCompra && ` · OC ${d.ordenCompra}`}</p></div>
            <div className="text-right text-sm"><p>Neto {fmtCLP(d.montoNeto)} · IVA {fmtCLP(d.iva)}</p><p className="text-base font-semibold">Total {fmtCLP(d.montoTotal)}</p>
              {d.duplicado && <a href={`/compras/documentos/${d.duplicado}`} className="badge bg-red-50 text-red-700">Ya registrado</a>}</div>
          </div>
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>#</th><th>Descripción</th><th className="text-right">Cantidad</th><th className="text-right">Precio unit.</th><th className="text-right">Total</th></tr></thead>
            <tbody>{d.lineas.map((l) => <tr key={l.numeroLinea}><td>{l.numeroLinea}</td><td>{l.descripcion}</td><td className="text-right">{fmtNum(l.cantidad)} {l.unidad}</td><td className="text-right tabular-nums">{fmtCLP(l.precioUnitario)}</td><td className="text-right tabular-nums">{fmtCLP(l.montoTotal)}</td></tr>)}</tbody>
          </table></div>
        </section>
      ))}
      {prev && prev.documentos.some((d) => !d.duplicado) && (
        <div className="flex justify-end gap-2"><button className="btn-secundario" onClick={() => { setPrev(null); setArchivo(null); }}>Cancelar</button><button className="btn-primario" onClick={() => enviar("confirmar")} disabled={cargando}>{cargando && <Loader2 className="size-4 animate-spin" />} Confirmar importación</button></div>
      )}
    </div>
  );
}
