import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Pestanas } from "@/components/ui/pestanas";
import { MaestroVista } from "@/components/maestros/maestro-vista";

export const metadata = { title: "Datos maestros" };
const VISTAS = [
  { clave: "centros", texto: "Centros de costo" }, { clave: "ubicaciones", texto: "Ubicaciones" },
  { clave: "responsables", texto: "Responsables" }, { clave: "cuentas", texto: "Plan de cuentas" },
];

export default async function Maestros({ searchParams }: { searchParams: Promise<{ vista?: string; q?: string }> }) {
  const u = await requerirPagina("admin.maestros");
  const sp = await searchParams;
  const vista = VISTAS.some((v) => v.clave === sp.vista) ? sp.vista! : "centros";
  return (
    <>
      <Encabezado titulo="Datos maestros" descripcion="Centros de costo, ubicaciones físicas, responsables de bienes y plan de cuentas contables" />
      <Pestanas activa={vista} items={VISTAS.map((v) => ({ ...v, href: `/admin/maestros?vista=${v.clave}` }))} />
      <MaestroVista entidad={vista} usuario={u} q={sp.q} ocultos={{ vista }} />
    </>
  );
}
