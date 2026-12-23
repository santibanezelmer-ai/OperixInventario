import Link from "@/components/ui/enlace";
import { requerirPagina } from "@/lib/auth";
import { opcionesActivo } from "@/lib/catalogos";
import { Encabezado } from "@/components/ui/encabezado";
import { ActivoForm } from "@/components/activos/activo-form";

export const metadata = { title: "Registrar bien" };

export default async function NuevoActivo() {
  const u = await requerirPagina("activos.crear");
  const opciones = await opcionesActivo(u);
  return (
    <>
      <Encabezado titulo="Registrar bien" migas={<Link href="/activos" className="link">Bienes</Link>} modulo="activos" />
      {opciones.centros.length === 0 && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">No hay centros de costo disponibles. Créelos en Administración › Datos maestros.</p>}
      <ActivoForm opciones={opciones} />
    </>
  );
}
