"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PackageCheck } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";

interface Det { id: number; nombre: string; unidad: string; solicitada: number; disponible: number }

export function Despacho({ id, detalles }: { id: number; detalles: Det[] }) {
  const router = useRouter();
  const toast = useToast();
  const [abierto, setAbierto] = useState(false);
  const [cant, setCant] = useState<Record<number, string>>(() => Object.fromEntries(detalles.map((d) => [d.id, String(Math.min(d.solicitada, Math.max(0, d.disponible)))])));
  const [resp, setResp] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    try {
      const r = await llamarApi<{ mensaje: string }>(`/api/solicitudes/${id}/despachar`, { body: { respuesta: resp, entregas: detalles.map((d) => ({ detalleId: d.id, cantidad: Number(cant[d.id]) || 0 })) } });
      toast("exito", r.mensaje); setAbierto(false); router.refresh();
    } catch (err) { toast("error", (err as Error).message); } finally { setEnviando(false); }
  };
  return (
    <>
      <button className="btn-primario" onClick={() => setAbierto(true)}><PackageCheck className="size-4" /> Despachar</button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Despachar solicitud" ancho="max-w-3xl">
        <form onSubmit={enviar} className="space-y-4">
          <p className="text-sm text-slate-600">Se registrará una salida de bodega con destino al centro solicitante. Si entrega menos de lo solicitado, la solicitud quedará con entrega parcial.</p>
          <table className="tabla">
            <thead><tr><th>Producto</th><th className="text-right">Solicitado</th><th className="text-right">Disponible</th><th className="w-36">A entregar</th></tr></thead>
            <tbody>{detalles.map((d) => (
              <tr key={d.id}><td className="text-sm">{d.nombre}</td><td className="text-right">{d.solicitada} {d.unidad}</td><td className={`text-right ${d.disponible < d.solicitada ? "text-red-600" : ""}`}>{d.disponible}</td>
                <td><input className="input" type="number" min={0} max={d.solicitada} step="any" value={cant[d.id]} onChange={(e) => setCant({ ...cant, [d.id]: e.target.value })} /></td></tr>
            ))}</tbody>
          </table>
          <label className="block"><span className="label">Observación</span><textarea className="input" value={resp} onChange={(e) => setResp(e.target.value)} maxLength={1000} /></label>
          <div className="flex justify-end gap-2"><button type="button" className="btn-secundario" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn-primario" disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />} Confirmar despacho</button></div>
        </form>
      </Modal>
    </>
  );
}
