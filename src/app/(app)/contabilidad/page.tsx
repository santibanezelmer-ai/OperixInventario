import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Kpi, Tarjeta, Vacio } from "@/components/ui/basicos";
import { ApiButton, ApiForm } from "@/components/ui/formularios";
import { Campo, CampoSelect } from "@/components/ui/campos";
import { fmtCLP, fmtFechaHora, MESES, periodoTexto, toNum, etiqueta } from "@/lib/format";
import { parametro } from "@/lib/parametros";
import { partesLocales } from "@/lib/zona";

export const metadata = { title: "Contabilidad" };

export default async function Contabilidad() {
  const u = await requerirPagina("contabilidad.ver");
  const [procesos, totales, ultimo, usuarios, modo] = await Promise.all([
    prisma.procesoContable.findMany({ orderBy: [{ anio: "desc" }, { mes: "desc" }, { id: "desc" }], take: 40 }),
    prisma.activo.aggregate({ where: { situacion: { not: "DADO_DE_BAJA" } }, _sum: { valorAdquisicion: true, valorActualizado: true, depreciacionAcumulada: true }, _count: true }),
    prisma.procesoContable.findFirst({ where: { tipo: "DEPRECIACION", estado: "PROCESADO" }, orderBy: [{ anio: "desc" }, { mes: "desc" }] }),
    prisma.usuario.findMany({ select: { id: true, nombre: true } }),
    parametro("depreciacion.inicio"),
  ]);
  const nombre = new Map(usuarios.map((x) => [x.id, x.nombre]));
  const hoy = partesLocales();
  const siguiente = ultimo ? (ultimo.mes === 12 ? { anio: ultimo.anio + 1, mes: 1 } : { anio: ultimo.anio, mes: ultimo.mes + 1 }) : { anio: hoy.anio, mes: hoy.mes };
  const ultimoVigente = procesos.find((p) => p.estado === "PROCESADO");
  const valor = toNum(totales._sum.valorActualizado);
  const dep = toNum(totales._sum.depreciacionAcumulada);

  return (
    <>
      <Encabezado titulo="Contabilidad y depreciación" descripcion="Depreciación lineal mensual, corrección monetaria anual y asientos contables automáticos" modulo="contabilidad"
        acciones={<><Link href="/contabilidad/factores" className="btn-secundario">Factores SII</Link><Link href="/contabilidad/asientos" className="btn-secundario">Asientos</Link><a href="/api/reportes/depreciacion?formato=xlsx" className="btn-secundario">Exportar depreciación</a></>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Valor de adquisición" valor={fmtCLP(totales._sum.valorAdquisicion)} detalle={`${totales._count} bienes vigentes`} />
        <Kpi titulo="Valor actualizado" valor={fmtCLP(valor)} detalle="Incluye corrección monetaria" />
        <Kpi titulo="Depreciación acumulada" valor={fmtCLP(dep)} tono="ambar" />
        <Kpi titulo="Valor libro" valor={fmtCLP(valor - dep)} tono="verde" detalle={ultimo ? `Último proceso: ${periodoTexto(ultimo.anio, ultimo.mes)}` : "Sin procesos"} />
      </div>

      {tiene(u, "contabilidad.procesar") && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Tarjeta titulo="Procesar depreciación mensual">
            <p className="mb-3 text-sm text-slate-600">Método lineal sobre el valor actualizado, distribuido en la vida útil restante. Inicio: {modo === "MES_ADQUISICION" ? "mes de adquisición" : "mes siguiente a la adquisición"}. Los períodos deben procesarse en forma correlativa{ultimo ? `; corresponde ${periodoTexto(siguiente.anio, siguiente.mes)}` : ""}.</p>
            <ApiForm url="/api/contabilidad/depreciacion" textoBoton="Procesar depreciación" className="grid grid-cols-2 items-end gap-3">
              <CampoSelect name="mes" label="Mes" opciones={MESES.map((m, i) => ({ value: i + 1, label: m }))} vacio={false} defaultValue={siguiente.mes} />
              <Campo name="anio" label="Año" type="number" min={1990} max={2200} defaultValue={siguiente.anio} />
            </ApiForm>
          </Tarjeta>
          <Tarjeta titulo="Procesar corrección monetaria anual">
            <p className="mb-3 text-sm text-slate-600">Aplica los factores SII del ejercicio al valor actualizado y a la depreciación acumulada inicial, generando el asiento de corrección. Requiere factores ingresados para todos los meses de origen involucrados y la cuenta de corrección monetaria configurada en Parámetros.</p>
            <ApiForm url="/api/contabilidad/correccion" textoBoton="Procesar corrección monetaria" className="grid grid-cols-2 items-end gap-3">
              <Campo name="anio" label="Ejercicio" type="number" min={1990} max={2200} defaultValue={hoy.mes === 12 ? hoy.anio : hoy.anio - 1} />
            </ApiForm>
          </Tarjeta>
        </div>
      )}

      <Tarjeta titulo="Procesos contables" className="mt-5" sinPadding>
        {procesos.length === 0 ? <Vacio texto="Aún no se han ejecutado procesos" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Período</th><th>Tipo</th><th className="text-right">Bienes</th><th className="text-right">Monto</th><th>Ejecutado</th><th>Estado</th><th /></tr></thead>
            <tbody>{procesos.map((p) => (
              <tr key={p.id}>
                <td>{p.tipo === "CORRECCION_MONETARIA" ? `Ejercicio ${p.anio}` : periodoTexto(p.anio, p.mes)}</td>
                <td>{etiqueta(p.tipo)}</td>
                <td className="text-right">{p.totalActivos}</td>
                <td className="text-right tabular-nums">{fmtCLP(p.totalMonto)}</td>
                <td className="text-xs">{fmtFechaHora(p.createdAt)}<span className="block text-slate-500">{p.ejecutadoPorId ? nombre.get(p.ejecutadoPorId) : ""}</span></td>
                <td><Badge valor={p.estado} /></td>
                <td className="text-right whitespace-nowrap">
                  <Link href={`/contabilidad/asientos?proceso=${p.id}`} className="btn-fantasma btn-sm">Asiento</Link>
                  <a href={`/api/reportes/depreciacion?formato=xlsx&proceso=${p.id}`} className="btn-fantasma btn-sm">Detalle</a>
                  {p.estado === "PROCESADO" && p.id === ultimoVigente?.id && tiene(u, "contabilidad.procesar") && <ApiButton url={`/api/contabilidad/procesos/${p.id}/anular`} className="btn-fantasma btn-sm text-red-600" confirmar="¿Anular este proceso? Se revertirán los valores de los bienes y se anulará su asiento.">Anular</ApiButton>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Tarjeta>
    </>
  );
}
