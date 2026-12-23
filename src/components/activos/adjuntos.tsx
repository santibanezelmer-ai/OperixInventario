"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Film, Upload, Trash2, Loader2, Download } from "lucide-react";
import { useToast } from "../ui/toaster";
import { llamarApi } from "../ui/api-client";
import { Modal } from "../ui/modal";
import { reducirFoto } from "@/lib/imagen";

export interface ArchivoUI { id: number; nombre: string; categoria: string; mime: string; tamano: number; descripcion: string | null; fecha: string }

const tamano = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

/** Archivos adjuntos y registro audiovisual (fotografías y videos) de un registro. */
export function Adjuntos({ entidad, entidadId, archivos, puedeEditar, aceptar }: { entidad: string; entidadId: number; archivos: ArchivoUI[]; puedeEditar: boolean; aceptar: string }) {
  const router = useRouter();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [desc, setDesc] = useState("");
  const [ver, setVer] = useState<ArchivoUI | null>(null);
  const medios = archivos.filter((a) => a.categoria !== "DOCUMENTO");
  const docs = archivos.filter((a) => a.categoria === "DOCUMENTO");

  const subir = async (files: FileList | null) => {
    if (!files?.length) return;
    setSubiendo(true);
    let subidos = 0;
    try {
      // De a uno: el servidor tiene poca memoria y cada archivo se revisa completo.
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.set("entidad", entidad); fd.set("entidadId", String(entidadId)); fd.set("descripcion", desc);
        fd.append("archivo", await reducirFoto(f));
        await llamarApi("/api/archivos", { form: fd });
        subidos++;
      }
      setDesc("");
    } catch (e) { toast("error", (e as Error).message); }
    if (subidos) { toast("exito", `${subidos} archivo(s) subido(s)`); router.refresh(); }
    setSubiendo(false);
    if (ref.current) ref.current.value = "";
  };
  const eliminar = async (a: ArchivoUI) => {
    if (!confirm(`¿Eliminar «${a.nombre}»?`)) return;
    try { await llamarApi(`/api/archivos/${a.id}`, { method: "DELETE" }); toast("exito", "Archivo eliminado"); router.refresh(); }
    catch (e) { toast("error", (e as Error).message); }
  };

  return (
    <div className="space-y-4">
      {puedeEditar && (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-slate-300 p-3 sm:flex-row sm:items-center">
          <input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={300} placeholder="Descripción (opcional)" className="input flex-1" />
          <input ref={ref} type="file" multiple accept={aceptar} className="hidden" onChange={(e) => subir(e.target.files)} />
          <button type="button" className="btn-secundario" disabled={subiendo} onClick={() => ref.current?.click()}>
            {subiendo ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Subir fotos, videos o documentos
          </button>
        </div>
      )}
      {archivos.length === 0 && <p className="py-4 text-center text-sm text-slate-500">Sin archivos adjuntos</p>}
      {medios.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {medios.map((a) => (
            <figure key={a.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <button type="button" onClick={() => setVer(a)} className="block aspect-[4/3] w-full">
                {a.categoria === "FOTOGRAFIA" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/archivos/${a.id}`} alt={a.descripcion || a.nombre} className="size-full object-cover" loading="lazy" />
                ) : <span className="grid size-full place-items-center text-slate-500"><Film className="size-8" /></span>}
              </button>
              <figcaption className="truncate px-2 py-1 text-xs text-slate-600">{a.descripcion || a.nombre}</figcaption>
              {puedeEditar && <button onClick={() => eliminar(a)} className="absolute top-1 right-1 rounded-md bg-white/90 p-1 text-red-600 opacity-0 shadow group-hover:opacity-100" aria-label="Eliminar"><Trash2 className="size-3.5" /></button>}
            </figure>
          ))}
        </div>
      )}
      {docs.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {docs.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2">
              <FileText className="size-4 text-slate-400" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm">{a.nombre}</p><p className="text-xs text-slate-500">{a.descripcion ? `${a.descripcion} · ` : ""}{tamano(a.tamano)} · {a.fecha}</p></div>
              <a href={`/api/archivos/${a.id}`} target="_blank" rel="noopener" className="btn-fantasma btn-sm"><Download className="size-3.5" /></a>
              {puedeEditar && <button onClick={() => eliminar(a)} className="btn-fantasma btn-sm text-red-600" aria-label="Eliminar"><Trash2 className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
      <Modal abierto={!!ver} onCerrar={() => setVer(null)} titulo={ver?.descripcion || ver?.nombre || ""} ancho="max-w-4xl">
        {ver?.categoria === "VIDEO" ? <video controls autoPlay className="max-h-[70vh] w-full rounded-lg bg-black" src={`/api/archivos/${ver.id}`} />
          // eslint-disable-next-line @next/next/no-img-element
          : ver ? <img src={`/api/archivos/${ver.id}`} alt={ver.nombre} className="mx-auto max-h-[70vh] rounded-lg" /> : null}
      </Modal>
    </div>
  );
}
