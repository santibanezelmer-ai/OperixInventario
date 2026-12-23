import { after } from "next/server";
import { requerirPagina, tieneAlguno } from "@/lib/auth";
import { NAVEGACION } from "@/components/layout/navegacion";
import { Shell } from "@/components/layout/shell";
import { generarAlertasSiCorresponde } from "@/lib/alertas";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requerirPagina();
  // Respaldo del cron: genera alertas automáticas como máximo una vez por hora.
  after(generarAlertasSiCorresponde);
  const nav = NAVEGACION.map((s) => ({ ...s, items: s.items.filter((i) => tieneAlguno(u, i.permisos)) })).filter((s) => s.items.length);
  return (
    <Shell nav={nav} usuario={{ nombre: u.nombre, email: u.email, rol: u.rolNombre }} ambiente={process.env.APP_ENV || "development"}>
      {children}
    </Shell>
  );
}
