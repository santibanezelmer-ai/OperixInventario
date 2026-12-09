"use client";
import { useState } from "react";
import { PlayCircle, ExternalLink } from "lucide-react";
import { Modal } from "./modal";

interface T { id: number; titulo: string; descripcion: string | null; url: string | null; archivoId: number | null }

export function BotonTutoriales({ modulo, tutoriales }: { modulo: string; tutoriales: T[] }) {
  const [abierto, setAbierto] = useState(false);
  const [sel, setSel] = useState<T | null>(tutoriales[0] ?? null);
  return (
    <>
      <button className="btn-fantasma" onClick={() => setAbierto(true)} title="Videos tutoriales del módulo">
        <PlayCircle className="size-4" /> Tutoriales{tutoriales.length > 0 && <span className="badge bg-marca-100 text-marca-700">{tutoriales.length}</span>}
      </button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Videos tutoriales" ancho="max-w-4xl">
        {tutoriales.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Aún no se han cargado videos tutoriales para este módulo.
            <br />El administrador puede agregarlos en Administración › Tutoriales (módulo «{modulo}»).
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[1fr_240px]">
            <div>
              {sel?.archivoId ? (
                <video key={sel.id} controls className="aspect-video w-full rounded-lg bg-black" src={`/api/archivos/${sel.archivoId}`} />
              ) : sel?.url ? (
                <a className="btn-primario" href={sel.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" /> Abrir video</a>
              ) : null}
              {sel && <><h3 className="mt-3 font-semibold">{sel.titulo}</h3><p className="text-sm text-slate-600">{sel.descripcion}</p></>}
            </div>
            <ul className="space-y-1">
              {tutoriales.map((t) => (
                <li key={t.id}>
                  <button onClick={() => setSel(t)} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${sel?.id === t.id ? "bg-marca-50 font-medium text-marca-800" : "hover:bg-slate-50"}`}>{t.titulo}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
}
