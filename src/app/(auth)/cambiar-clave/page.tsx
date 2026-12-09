import { redirect } from "next/navigation";
import { getUsuario } from "@/lib/auth";
import { CambiarClaveForm } from "./form";

export const metadata = { title: "Cambiar contraseña" };

export default async function Page() {
  const u = await getUsuario();
  if (!u) redirect("/login");
  return (
    <div className="w-full max-w-sm">
      <h2 className="text-2xl font-semibold text-slate-900">Cambiar contraseña</h2>
      <p className="mt-1 text-sm text-slate-500">{u.debeCambiarClave ? "Por seguridad debe definir una nueva contraseña antes de continuar." : u.email}</p>
      <CambiarClaveForm />
    </div>
  );
}
