"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Campo, CampoSelect, CampoArea } from "@/components/ui/campos";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";
import { MODULOS_TUTORIAL } from "./modulos";



export function NuevoTutorial() {
  const router = useRouter();
  const toast = useToast();
  const [abierto, setAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEnviando(true);
    try {
      const r = await llamarApi<{ mensaje: string }>("/api/admin/tutoriales", { form: new FormData(e.currentTarget) });
      toast("exito", r.mensaje); setAbierto(false); router.refresh();
    } catch (err) { toast("error", (err as Error).message); } finally { setEnviando(false); }
  };
  return (
    <>
      <button className="btn-primario" onClick={() => setAbierto(true)}><Plus className="size-4" /> Nuevo tutorial</button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Publicar video tutorial">
        <form onSubmit={enviar} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoSelect name="modulo" label="Módulo" required opciones={MODULOS_TUTORIAL} />
            <Campo name="orden" label="Orden" type="number" min={0} defaultValue={0} />
          </div>
          <Campo name="titulo" label="Título" required maxLength={200} />
          <CampoArea name="descripcion" label="Descripción" maxLength={600} />
          <label className="block"><span className="label">Video (mp4, webm o mov)</span><input type="file" name="archivo" accept=".mp4,.m4v,.webm,.mov,video/*" className="input" /></label>
          <Campo name="url" label="…o enlace a video institucional" type="url" maxLength={500} placeholder="https://" />
          <div className="flex justify-end gap-2"><button type="button" className="btn-secundario" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn-primario" disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />} Publicar</button></div>
        </form>
      </Modal>
    </>
  );
}
