import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Vacio } from "@/components/ui/basicos";
import { ModalForm } from "@/components/ui/formularios";
import { Campo, CampoArea } from "@/components/ui/campos";
import { fmtFechaHora, periodoTexto } from "@/lib/format";
import { partesLocales } from "@/lib/zona";

export const metadata = { title: "Cierre mensual" };

export default async function Cierre() {
  const u = await requerirPagina("admin.cierre", "admin.cierre_reabrir");
  const hoy = partesLocales();
  const cierres = await prisma.cierreMensual.findMany({ include: { eventos: { orderBy: { createdAt: "desc" } } } });
  const porClave = new Map(cierres.map((c) => [`${c.anio}-${c.mes}`, c]));
  const periodos: { anio: number; mes: number }[] = [];
  for (let i = 0; i < 24; i++) { const d = new Date(Date.UTC(hoy.anio, hoy.mes - 1 - i, 1)); periodos.push({ anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }); }
  const usuarios = new Map((await prisma.usuario.findMany({ select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  const eventos = cierres.flatMap((c) => c.eventos.map((e) => ({ ...e, anio: c.anio, mes: c.mes }))).sort((a, b) => +b.createdAt - +a.createdAt).slice(0, 50);
  return (
    <>
      <Encabezado titulo="Cierre mensual" descripcion="Un período cerrado bloquea altas, movimientos de bodega, procesos contables y bajas con fecha en ese mes. La reapertura requiere permiso especial, motivo y resolución, y queda auditada." />
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <table className="tabla">
            <thead><tr><th>Período</th><th>Estado</th><th>Último evento</th><th /></tr></thead>
            <tbody>{periodos.map(({ anio, mes }) => {
              const c = porClave.get(`${anio}-${mes}`);
              const e = c?.eventos[0];
              return (
                <tr key={`${anio}-${mes}`}>
                  <td className="font-medium">{periodoTexto(anio, mes)}</td>
                  <td>{c?.estado === "CERRADO" ? <Badge color="gris">Cerrado</Badge> : c?.estado === "REABIERTO" ? <Badge color="ambar">Reabierto</Badge> : <Badge color="verde">Abierto</Badge>}</td>
                  <td className="text-xs text-slate-600">{e ? `${e.accion === "CIERRE" ? "Cerrado" : "Reabierto"} ${fmtFechaHora(e.createdAt)} por ${usuarios.get(e.usuarioId ?? 0) ?? "—"}` : "—"}</td>
                  <td className="text-right">
                    {c?.estado !== "CERRADO" && tiene(u, "admin.cierre") && (
                      <ModalForm boton="Cerrar" claseBoton="btn-secundario btn-sm" titulo={`Cerrar ${periodoTexto(anio, mes)}`} url="/api/admin/cierre" extra={{ anio, mes, accion: "cerrar" }} textoBoton="Cerrar período" ancho="max-w-lg">
                        <p className="text-sm text-slate-600">Antes de cerrar, verifique que estén procesadas la depreciación y, si corresponde, la corrección monetaria del período. Los períodos se cierran en orden cronológico.</p>
                        <CampoArea name="motivo" label="Observación" maxLength={1000} />
                      </ModalForm>
                    )}
                    {c?.estado === "CERRADO" && tiene(u, "admin.cierre_reabrir") && (
                      <ModalForm boton="Reabrir" claseBoton="btn-fantasma btn-sm" titulo={`Reapertura autorizada de ${periodoTexto(anio, mes)}`} url="/api/admin/cierre" extra={{ anio, mes, accion: "reabrir" }} textoBoton="Reabrir período" ancho="max-w-lg">
                        <Campo name="resolucion" label="N° de resolución / autorización" required maxLength={100} />
                        <CampoArea name="motivo" label="Motivo de la reapertura" required maxLength={1000} />
                      </ModalForm>
                    )}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </section>
        <section className="card h-fit">
          <h2 className="border-b border-slate-100 px-5 py-3 font-semibold">Bitácora de cierres</h2>
          {eventos.length === 0 ? <Vacio texto="Sin eventos" /> : (
            <ul className="divide-y divide-slate-100">{eventos.map((e) => (
              <li key={e.id} className="px-5 py-3 text-sm"><p className="font-medium">{e.accion === "CIERRE" ? "Cierre" : "Reapertura"} · {periodoTexto(e.anio, e.mes)}</p>
                <p className="text-xs text-slate-500">{fmtFechaHora(e.createdAt)} · {usuarios.get(e.usuarioId ?? 0)}</p>
                {e.resolucion && <p className="text-xs">Resolución: {e.resolucion}</p>}{e.motivo && <p className="text-xs text-slate-600">{e.motivo}</p>}</li>
            ))}</ul>
          )}
        </section>
      </div>
    </>
  );
}
