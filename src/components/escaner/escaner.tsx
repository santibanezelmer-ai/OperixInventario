"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard } from "lucide-react";

/**
 * Lector de QR y códigos de barras con la cámara del dispositivo (celular, tablet o notebook).
 * No requiere lectores especializados. Incluye ingreso manual como alternativa.
 */
export function Escaner({ onLectura, pausaMs = 1800 }: { onLectura: (texto: string) => void; pausaMs?: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const controles = useRef<{ stop: () => void } | null>(null);
  const ultimo = useRef<{ t: string; at: number }>({ t: "", at: 0 });
  const [activo, setActivo] = useState(false);
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  const cb = useRef(onLectura);
  cb.current = onLectura;

  const detener = () => { controles.current?.stop(); controles.current = null; setActivo(false); };
  const iniciar = async () => {
    setError("");
    if (!window.isSecureContext) { setError("La cámara requiere conexión segura (HTTPS)."); return; }
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const lector = new BrowserMultiFormatReader();
      controles.current = await lector.decodeFromConstraints({ video: { facingMode: { ideal: "environment" } } }, video.current!, (res) => {
        if (!res) return;
        const t = res.getText();
        const ahora = Date.now();
        if (t === ultimo.current.t && ahora - ultimo.current.at < pausaMs * 3) return;
        if (ahora - ultimo.current.at < pausaMs) return;
        ultimo.current = { t, at: ahora };
        navigator.vibrate?.(80);
        cb.current(t);
      });
      setActivo(true);
    } catch (e) {
      setError((e as Error).name === "NotAllowedError" ? "Permiso de cámara denegado. Habilítelo en el navegador." : "No fue posible acceder a la cámara.");
    }
  };
  useEffect(() => () => controles.current?.stop(), []);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl bg-slate-900" style={{ aspectRatio: "4 / 3" }}>
        <video ref={video} className="size-full object-cover" muted playsInline />
        {activo && <div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />}
        {!activo && (
          <div className="absolute inset-0 grid place-items-center p-4 text-center">
            <button type="button" className="btn-primario" onClick={iniciar}><Camera className="size-4" /> Activar cámara</button>
          </div>
        )}
      </div>
      {activo && <button type="button" className="btn-secundario w-full" onClick={detener}><CameraOff className="size-4" /> Detener cámara</button>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { cb.current(manual.trim()); setManual(""); } }}>
        <div className="relative flex-1">
          <Keyboard className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input value={manual} onChange={(e) => setManual(e.target.value)} className="input pl-9" placeholder="Ingreso manual o lector USB" aria-label="Código" />
        </div>
        <button className="btn-secundario">Buscar</button>
      </form>
    </div>
  );
}
