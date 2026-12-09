"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useToast } from "./toaster";
import { Modal } from "./modal";
import { llamarApi, formAObjeto } from "./api-client";

type Exito = "refresh" | `/${string}` | `redirect:id:${string}`;

/** Sube archivos capturados (fotos/videos) al registro recién creado. */
async function subirAdjuntos(entidad: string, ids: number[], archivos: File[]) {
  for (const id of ids) {
    const fd = new FormData();
    fd.set("entidad", entidad); fd.set("entidadId", String(id)); fd.set("descripcion", "Registro audiovisual");
    archivos.forEach((f) => fd.append("archivo", f));
    await llamarApi("/api/archivos", { form: fd });
  }
}

function useEnvio(url: string, method: string, exito: Exito, mensaje?: string, alTerminar?: () => void, adjuntarA?: string, adjuntarId?: number) {
  const router = useRouter();
  const toast = useToast();
  const [enviando, setEnviando] = useState(false);
  const enviar = async (body?: unknown, archivos: File[] = []) => {
    setEnviando(true);
    try {
      const r = await llamarApi<{ id?: number; ids?: number[]; mensaje?: string }>(url, { method, body });
      toast("exito", r?.mensaje || mensaje || "Operación realizada correctamente");
      if (adjuntarA && archivos.length) {
        const ids = adjuntarId ? [adjuntarId] : r?.ids?.length ? r.ids : r?.id ? [r.id] : [];
        try { await subirAdjuntos(adjuntarA, ids, archivos); toast("exito", `${archivos.length} archivo(s) adjuntado(s)`); }
        catch (e) { toast("error", `El registro quedó guardado, pero los archivos no se pudieron subir: ${(e as Error).message}`); }
      }
      alTerminar?.();
      if (exito === "refresh") router.refresh();
      else if (exito.startsWith("redirect:id:")) router.push(exito.slice(12).replace(":id", String(r?.id ?? "")));
      else router.push(exito);
      return true;
    } catch (e) {
      toast("error", (e as Error).message);
      return false;
    } finally {
      setEnviando(false);
    }
  };
  return { enviar, enviando };
}

/** Formulario que envía sus campos como JSON a la API. */
export function ApiForm({ url, method = "POST", exito = "refresh", mensaje, textoBoton = "Guardar", children, alTerminar, extra, className, adjuntarA, adjuntarId }: {
  url: string; method?: string; exito?: Exito; mensaje?: string; textoBoton?: string; children: React.ReactNode;
  alTerminar?: () => void; extra?: Record<string, unknown>; className?: string;
  /** Entidad de /api/archivos a la que se suben los archivos de los campos <CampoCaptura> tras crear el registro. */
  adjuntarA?: string;
  /** Registro existente al que se adjuntan (si no, se usa el id que devuelve la API). */
  adjuntarId?: number;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const { enviar, enviando } = useEnvio(url, method, exito, mensaje, alTerminar, adjuntarA, adjuntarId);
  return (
    <form ref={ref} className={className ?? "space-y-4"} onSubmit={async (e) => {
      e.preventDefault();
      const archivos = adjuntarA ? Array.from(ref.current!.querySelectorAll<HTMLInputElement>('input[type="file"][data-captura]')).flatMap((i) => Array.from(i.files ?? [])) : [];
      await enviar({ ...formAObjeto(ref.current!), ...extra }, archivos);
    }}>
      {children}
      <div className="flex justify-end gap-2 pt-2">
        <button type="submit" className="btn-primario" disabled={enviando}>
          {enviando && <Loader2 className="size-4 animate-spin" />} {textoBoton}
        </button>
      </div>
    </form>
  );
}

/** Botón que abre un modal con un formulario API. */
export function ModalForm({ boton, titulo, claseBoton = "btn-primario", ancho, ...form }: {
  boton: React.ReactNode; titulo: string; claseBoton?: string; ancho?: string;
} & Omit<Parameters<typeof ApiForm>[0], "alTerminar">) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className={claseBoton} onClick={() => setAbierto(true)}>{boton}</button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo={titulo} ancho={ancho}>
        <ApiForm {...form} alTerminar={() => setAbierto(false)} />
      </Modal>
    </>
  );
}

/** Botón de acción directa (aprobar, anular, etc.) con confirmación y motivo opcional. */
export function ApiButton({ url, method = "POST", body, confirmar, motivo, children, className = "btn-secundario btn-sm", exito = "refresh", mensaje }: {
  url: string; method?: string; body?: Record<string, unknown>; confirmar?: string;
  motivo?: { etiqueta: string; campo?: string; obligatorio?: boolean };
  children: React.ReactNode; className?: string; exito?: Exito; mensaje?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const { enviar, enviando } = useEnvio(url, method, exito, mensaje, () => setAbierto(false));
  if (motivo) {
    return (
      <>
        <button type="button" className={className} onClick={() => setAbierto(true)} disabled={enviando}>{children}</button>
        <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo={confirmar ?? "Confirmar acción"} ancho="max-w-lg">
          <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await enviar({ ...body, [motivo.campo ?? "motivo"]: texto }); }}>
            <label className="block"><span className="label">{motivo.etiqueta}{motivo.obligatorio !== false && " *"}</span>
              <textarea className="input min-h-24" value={texto} onChange={(e) => setTexto(e.target.value)} required={motivo.obligatorio !== false} maxLength={1000} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
              <button type="submit" className="btn-primario" disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />}Confirmar</button>
            </div>
          </form>
        </Modal>
      </>
    );
  }
  return (
    <button type="button" className={className} disabled={enviando} onClick={async () => {
      if (confirmar && !window.confirm(confirmar)) return;
      await enviar(body ?? {});
    }}>
      {enviando && <Loader2 className="size-3.5 animate-spin" />}{children}
    </button>
  );
}

/** Captura de fotografías y videos (en teléfonos y tablets abre la cámara o la galería). Se sube al crear el registro. */
export function CampoCaptura({ etiqueta = "Fotografías y videos (opcional)" }: { etiqueta?: string }) {
  const [n, setN] = useState(0);
  return (
    <label className="block">
      <span className="label">{etiqueta}</span>
      <input type="file" data-captura multiple accept="image/*,video/*,.heic,.jpg,.jpeg,.png,.webp,.mp4,.mov,.m4v,.webm" className="input py-1.5"
        onChange={(e) => setN(e.target.files?.length ?? 0)} />
      <span className="mt-1 block text-xs text-slate-500">{n ? `${n} archivo(s) seleccionado(s)` : "Desde un teléfono o tablet puede tomar la foto o grabar el video directamente."}</span>
    </label>
  );
}
