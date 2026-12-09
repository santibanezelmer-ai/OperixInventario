"use client";
import { useState } from "react";

export function CambiarClaveForm() {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  return (
    <form className="mt-6 space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if (fd.get("nueva") !== fd.get("repetir")) return setMsg({ ok: false, t: "Las contraseñas no coinciden" });
      const res = await fetch("/api/auth/clave", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actual: fd.get("actual"), nueva: fd.get("nueva") }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setMsg({ ok: false, t: d.error || "Error" });
      setMsg({ ok: true, t: "Contraseña actualizada" });
      setTimeout(() => (window.location.href = "/"), 800);
    }}>
      <label className="block"><span className="label">Contraseña actual</span><input name="actual" type="password" required className="input" autoComplete="current-password" /></label>
      <label className="block"><span className="label">Nueva contraseña</span><input name="nueva" type="password" required minLength={10} className="input" autoComplete="new-password" />
        <span className="mt-1 block text-xs text-slate-500">Mínimo 10 caracteres, con mayúsculas, minúsculas y números.</span></label>
      <label className="block"><span className="label">Repetir nueva contraseña</span><input name="repetir" type="password" required className="input" autoComplete="new-password" /></label>
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.t}</p>}
      <div className="flex gap-2"><a href="/" className="btn-secundario flex-1">Volver</a><button className="btn-primario flex-1">Guardar</button></div>
    </form>
  );
}
