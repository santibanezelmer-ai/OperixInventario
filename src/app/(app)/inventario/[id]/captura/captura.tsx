"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, Copy } from "lucide-react";
import { Escaner } from "@/components/escaner/escaner";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";

interface Lectura { t: number; resultado: string; mensaje: string }
const ICONO: Record<string, React.ReactNode> = {
  ENCONTRADO: <CheckCircle2 className="size-5 text-emerald-600" />, REPETIDO: <Copy className="size-5 text-slate-500" />,
  FUERA_DE_ALCANCE: <AlertTriangle className="size-5 text-amber-600" />, NO_REGISTRADO: <XCircle className="size-5 text-red-600" />,
};

export function Captura({ campanaId, centros, ubicaciones }: { campanaId: number; centros: { value: number; label: string }[]; ubicaciones: { value: number; label: string; centro: number }[] }) {
  const toast = useToast();
  const [centro, setCentro] = useState<number | null>(centros.length === 1 ? centros[0].value : null);
  const [ubicacion, setUbicacion] = useState<number | null>(null);
  const [estado, setEstado] = useState("");
  const [lecturas, setLecturas] = useState<Lectura[]>([]);
  const [desc, setDesc] = useState("");
  const ubs = useMemo(() => ubicaciones.filter((u) => u.centro === centro), [ubicaciones, centro]);
  const cont = (r: string) => lecturas.filter((l) => l.resultado === r).length;

  const enviar = async (body: Record<string, unknown>) => {
    try {
      const r = await llamarApi<{ resultado: string; mensaje: string; difiere?: boolean }>(`/api/inventario/${campanaId}/lectura`, { body: { centroCostoId: centro, ubicacionId: ubicacion, estadoFisico: estado, dispositivo: navigator.userAgent.slice(0, 200), ...body } });
      setLecturas((l) => [{ t: Date.now(), resultado: r.resultado, mensaje: r.mensaje }, ...l].slice(0, 50));
      toast(r.resultado === "ENCONTRADO" && !r.difiere ? "exito" : r.resultado === "REPETIDO" ? "info" : "error", r.mensaje);
    } catch (e) { toast("error", (e as Error).message); }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <div className="card card-body grid gap-3 sm:grid-cols-3">
          <label><span className="label">Centro de costo</span><select className="input" value={centro ?? ""} onChange={(e) => { setCentro(Number(e.target.value) || null); setUbicacion(null); }}><option value="">— Seleccione —</option>{centros.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          <label><span className="label">Ubicación / recinto</span><select className="input" value={ubicacion ?? ""} onChange={(e) => setUbicacion(Number(e.target.value) || null)}><option value="">— Sin especificar —</option>{ubs.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          <label><span className="label">Estado físico observado</span><select className="input" value={estado} onChange={(e) => setEstado(e.target.value)}><option value="">— No evaluar —</option><option value="BUENO">Bueno</option><option value="REGULAR">Regular</option><option value="MALO">Malo</option></select></label>
        </div>
        <div className="card card-body">
          {!centro ? <p className="py-8 text-center text-sm text-amber-700">Seleccione el centro de costo donde está realizando la toma.</p> : <Escaner onLectura={(codigo) => enviar({ codigo })} />}
        </div>
        <form className="card card-body space-y-2" onSubmit={(e) => { e.preventDefault(); if (desc.trim()) { enviar({ noRegistrado: true, descripcion: desc.trim() }); setDesc(""); } }}>
          <span className="label">Bien sin etiqueta / no registrado</span>
          <div className="flex gap-2"><input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} className="input flex-1" placeholder="Descripción del bien encontrado sin registro" /><button className="btn-secundario" disabled={!centro}>Anotar</button></div>
        </form>
      </div>
      <aside className="card">
        <div className="grid grid-cols-4 border-b border-slate-100 text-center text-xs">
          {[["ENCONTRADO", "Encontrados"], ["REPETIDO", "Repetidos"], ["FUERA_DE_ALCANCE", "Fuera"], ["NO_REGISTRADO", "No reg."]].map(([k, t]) => <div key={k} className="py-3"><p className="text-xl font-semibold">{cont(k)}</p><p className="text-slate-500">{t}</p></div>)}
        </div>
        <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
          {lecturas.length === 0 && <li className="py-10 text-center text-sm text-slate-500">Las lecturas de esta sesión aparecerán aquí</li>}
          {lecturas.map((l) => <li key={l.t} className="flex items-start gap-2 px-4 py-2.5 text-sm">{ICONO[l.resultado]}<span>{l.mensaje}</span></li>)}
        </ul>
      </aside>
    </div>
  );
}
