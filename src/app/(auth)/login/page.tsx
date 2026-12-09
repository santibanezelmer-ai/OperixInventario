import { redirect } from "next/navigation";
import { getUsuario } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Ingreso" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ volver?: string; expirada?: string }> }) {
  const sp = await searchParams;
  if (await getUsuario()) redirect("/");
  const volver = sp.volver?.startsWith("/") && !sp.volver.startsWith("//") ? sp.volver : "/";
  return (
    <div className="w-full max-w-sm">
      <div className="mb-8 lg:hidden"><p className="text-lg font-bold tracking-wider text-marca-900">OPERIX <span className="font-medium text-marca-600">INVENTARIO</span></p></div>
      <h2 className="text-2xl font-semibold text-slate-900">Ingresar</h2>
      <p className="mt-1 text-sm text-slate-500">Use su correo institucional y contraseña.</p>
      {sp.expirada && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Su sesión expiró. Ingrese nuevamente.</p>}
      <LoginForm volver={volver} />
    </div>
  );
}
