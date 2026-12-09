import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { ArbolClasificador } from "@/components/clasificador/arbol";

export const metadata = { title: "Clasificador de bienes" };

export default async function Clasificador() {
  const u = await requerirPagina("clasificador.gestionar", "activos.ver");
  const [nodos, cuentas, conteo] = await Promise.all([
    prisma.clasificacion.findMany({ orderBy: { codigo: "asc" } }),
    prisma.cuentaContable.findMany({ where: { activa: true }, orderBy: { codigo: "asc" } }),
    prisma.activo.groupBy({ by: ["clasificacionId"], _count: true }),
  ]);
  const n = new Map(conteo.map((c) => [c.clasificacionId, c._count]));
  return (
    <>
      <Encabezado titulo="Clasificador de bienes" descripcion="Clasificación jerárquica de cuatro niveles asociada al plan de cuentas" modulo="clasificador" />
      {cuentas.length === 0 && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">No hay cuentas contables registradas. Cárguelas en Administración › Datos maestros › Plan de cuentas para asociarlas al clasificador.</p>}
      <ArbolClasificador editable={tiene(u, "clasificador.gestionar")} cuentas={cuentas.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }))}
        nodos={nodos.map((x) => ({ id: x.id, codigo: x.codigo, nombre: x.nombre, nivel: x.nivel, padreId: x.padreId, activa: x.activa, depreciable: x.depreciable, vidaUtilMeses: x.vidaUtilMeses, cuentaActivoId: x.cuentaActivoId, cuentaDepAcumId: x.cuentaDepAcumId, cuentaGastoDepId: x.cuentaGastoDepId, activos: n.get(x.id) ?? 0 }))} />
    </>
  );
}
