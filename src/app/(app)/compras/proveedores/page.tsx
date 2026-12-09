import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { MaestroVista } from "@/components/maestros/maestro-vista";

export const metadata = { title: "Proveedores" };
export default async function Proveedores({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requerirPagina("compras.ver");
  return (<><Encabezado titulo="Proveedores" descripcion="Registro de proveedores (también se crean automáticamente al importar XML)" modulo="compras" /><MaestroVista entidad="proveedores" usuario={u} q={(await searchParams).q} /></>);
}
