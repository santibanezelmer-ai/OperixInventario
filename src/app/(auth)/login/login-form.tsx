"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";

export function LoginForm({ volver }: { volver: string }) {
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  return (
    <form className="mt-6 space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setError(""); setCargando(true);
      const fd = new FormData(e.currentTarget);
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }) });
      const data = await res.json().catch(() => ({}));
      setCargando(false);
      if (!res.ok) return setError(data.error || "No fue posible ingresar");
      window.location.href = data.debeCambiarClave ? "/cambiar-clave" : volver;
    }}>
      <label className="block"><span className="label">Correo electrónico</span><input name="email" type="email" autoComplete="username" required className="input" /></label>
      <label className="block"><span className="label">Contraseña</span><input name="password" type="password" autoComplete="current-password" required className="input" /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button className="btn-primario w-full py-2.5" disabled={cargando}>{cargando && <Loader2 className="size-4 animate-spin" />} Ingresar</button>
    </form>
  );
}
