import Link from "@/components/ui/enlace";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Paginacion, Vacio } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { ApiButton, ModalForm, CampoCaptura } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoArea } from "@/components/ui/campos";
import { etiqueta, fmtCLP, fmtFecha, fmtFechaHora, hoyISO, toNum } from "@/lib/format";

export const metadata = { title: "Bajas" };
const PP = 25;
const DESTINOS = [{ value: "DONACION", label: "Donación" }, { value: "REMATE", label: "Remate" }, { value: "RECICLAJE", label: "Reciclaje" }, { value: "DESTRUCCION", label: "Destrucción" }];

export default async function Bajas({ searchParams }: { searchParams: Promise<{ vista?: string; pagina?: string; estado?: string; destino?: string }> }) {
  const u = await requerirPagina("movimientos.ver", "bajas.solicitar", "bajas.aprobar");
  const sp = await searchParams;
  const vista = sp.vista === "dados" ? "dados" : "solicitudes";
  const pagina = Math.max(1, Number(sp.pagina) || 1);
  const fc = u.centros ? { centroCostoId: { in: u.centros } } : {};
  const alcance = u.centros ? { detalles: { some: { activo: fc } } } : {};
  const pendientes = await prisma.solicitudMovimiento.count({ where: { tipo: "BAJA", estado: "PENDIENTE", ...alcance } });
  const usuarios = new Map((await prisma.usuario.findMany({ select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  let contenido: React.ReactNode;

  if (vista === "solicitudes") {
    const where = { tipo: "BAJA" as const, ...(sp.estado ? { estado: sp.estado as "PENDIENTE" } : {}), ...alcance };
    const [total, filas] = await Promise.all([
      prisma.solicitudMovimiento.count({ where }),
      prisma.solicitudMovimiento.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { detalles: { include: { activo: { select: { id: true, codigo: true, descripcion: true, valorActualizado: true, depreciacionAcumulada: true } } } } } }),
    ]);
    contenido = (
      <section className="card">
        <form className="flex gap-2 border-b border-slate-100 p-3">
          <select name="estado" defaultValue={sp.estado ?? ""} className="input w-48"><option value="">Todos</option><option value="PENDIENTE">Pendientes</option><option value="APROBADA">Aprobadas</option><option value="RECHAZADA">Rechazadas</option><option value="ANULADA">Anuladas</option></select>
          <button className="btn-secundario">Filtrar</button>
        </form>
        {filas.length === 0 ? <Vacio texto="No hay solicitudes de baja" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>N°</th><th>Bienes</th><th className="text-right">Valor libro</th><th>Destino propuesto</th><th>Fundamento</th><th>Estado</th><th /></tr></thead>
            <tbody>{filas.map((s) => {
              const libro = s.detalles.reduce((t, d) => t + toNum(d.activo.valorActualizado) - toNum(d.activo.depreciacionAcumulada), 0);
              return (
                <tr key={s.id}>
                  <td className="font-mono text-xs"><Link className="link" href={`/movimientos/${s.id}`}>{s.numero}</Link><span className="block font-sans text-slate-500">{fmtFechaHora(s.createdAt)}</span><span className="block font-sans text-slate-500">{usuarios.get(s.solicitanteId)}</span></td>
                  <td>{s.detalles.map((d) => <Link key={d.activo.id} href={`/activos/${d.activo.id}`} className="link block text-xs">{d.activo.codigo} {d.activo.descripcion}</Link>)}</td>
                  <td className="text-right tabular-nums">{fmtCLP(libro)}</td>
                  <td>{etiqueta(s.destinoFinal)}</td>
                  <td className="max-w-xs text-xs text-slate-600">{s.motivo}{s.resolucionNumero && <p className="mt-1">Resolución: {s.resolucionNumero}</p>}{s.observacionResolucion && <p className="text-slate-500">{s.observacionResolucion}</p>}</td>
                  <td><Badge valor={s.estado} /></td>
                  <td className="text-right whitespace-nowrap">{s.estado === "PENDIENTE" && <div className="flex justify-end gap-1">
                    {tiene(u, "bajas.aprobar") && (
                      <ModalForm boton="Aprobar" claseBoton="btn-exito btn-sm" titulo={`Aprobar baja ${s.numero}`} url={`/api/movimientos/${s.id}/aprobar`} textoBoton="Aprobar baja" ancho="max-w-lg" adjuntarA="solicitudMov" adjuntarId={s.id}>
                        <p className="text-sm text-slate-600">Se dará de baja {s.detalles.length} bien(es) con fecha de hoy y se generará el asiento contable de baja. Esta operación no puede deshacerse.</p>
                        <Campo name="resolucionNumero" label="N° de resolución / acto administrativo" required maxLength={60} />
                        <CampoArea name="observacion" label="Observación" maxLength={1000} />
                        <CampoCaptura etiqueta="Fotos, videos o acta escaneada (opcional)" />
                      </ModalForm>
                    )}
                    {tiene(u, "bajas.aprobar") && <ApiButton url={`/api/movimientos/${s.id}/rechazar`} motivo={{ etiqueta: "Motivo del rechazo", campo: "observacion" }} confirmar={`Rechazar ${s.numero}`}>Rechazar</ApiButton>}
                    {s.solicitanteId === u.id && <ApiButton url={`/api/movimientos/${s.id}/anular`} className="btn-fantasma btn-sm" confirmar="¿Anular la solicitud de baja?">Anular</ApiButton>}
                  </div>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  } else {
    const where = { ...fc, situacion: "DADO_DE_BAJA" as const, ...(sp.destino === "PENDIENTE" ? { destinoFinalFecha: null } : sp.destino ? { destinoFinal: sp.destino as "DONACION" } : {}) };
    const [total, filas] = await Promise.all([
      prisma.activo.count({ where }),
      prisma.activo.findMany({ where, orderBy: { fechaBaja: "desc" }, skip: (pagina - 1) * PP, take: PP, include: { centroCosto: true } }),
    ]);
    contenido = (
      <section className="card">
        <form className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <input type="hidden" name="vista" value="dados" />
          <select name="destino" defaultValue={sp.destino ?? ""} className="input w-56"><option value="">Todos los destinos</option><option value="PENDIENTE">Destino final pendiente</option>{DESTINOS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
          <button className="btn-secundario">Filtrar</button>
          <a className="btn-fantasma" href="/api/reportes/bajas?formato=xlsx">Exportar Excel</a>
          <a className="btn-fantasma" href="/api/reportes/bajas?formato=pdf">Exportar PDF</a>
        </form>
        {filas.length === 0 ? <Vacio texto="No hay bienes dados de baja" /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Código</th><th>Descripción</th><th>Centro</th><th>Fecha baja</th><th>Destino final</th><th>Ejecución</th><th /></tr></thead>
            <tbody>{filas.map((a) => (
              <tr key={a.id}>
                <td><Link href={`/activos/${a.id}`} className="link font-mono text-xs">{a.codigo}</Link></td>
                <td>{a.descripcion}</td>
                <td className="text-xs">{a.centroCosto.nombre}</td>
                <td>{fmtFecha(a.fechaBaja)}</td>
                <td>{etiqueta(a.destinoFinal)}</td>
                <td className="text-xs">{a.destinoFinalFecha ? <>{fmtFecha(a.destinoFinalFecha)}<p className="text-slate-500">{a.destinoFinalDetalle}</p></> : <Badge color="ambar">Pendiente</Badge>}</td>
                <td className="text-right">{tiene(u, "bajas.aprobar") && (
                  <ModalForm boton={a.destinoFinalFecha ? "Modificar" : "Registrar destino"} claseBoton="btn-secundario btn-sm" titulo={`Destino final de ${a.codigo}`} url={`/api/bajas/${a.id}/destino`} ancho="max-w-lg" adjuntarA="activo" adjuntarId={a.id}>
                    <CampoSelect name="destinoFinal" label="Destino final" required opciones={DESTINOS} vacio={false} defaultValue={a.destinoFinal ?? "DONACION"} />
                    <Campo name="fecha" label="Fecha de ejecución" type="date" required defaultValue={hoyISO()} />
                    <CampoArea name="detalle" label="Detalle (institución receptora, N° de acta, empresa de reciclaje, etc.)" required maxLength={500} defaultValue={a.destinoFinalDetalle ?? ""} />
                    <CampoCaptura etiqueta="Evidencia de la ejecución: fotos, video o acta (opcional)" />
                  </ModalForm>
                )}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Paginacion total={total} pagina={pagina} porPagina={PP} params={sp as Record<string, string>} />
      </section>
    );
  }

  return (
    <>
      <Encabezado titulo="Bajas y destino final" descripcion="Solicitud, aprobación con resolución, asiento contable y registro de donación, remate, reciclaje o destrucción" modulo="bajas"
        acciones={tiene(u, "bajas.solicitar") && <Link href="/movimientos/nueva?tipo=BAJA" className="btn-primario"><Plus className="size-4" /> Solicitar baja</Link>} />
      <Pestanas activa={vista} items={[
        { clave: "solicitudes", texto: "Solicitudes de baja", href: "/bajas", contador: pendientes },
        { clave: "dados", texto: "Bienes dados de baja", href: "/bajas?vista=dados" },
      ]} />
      {contenido}
    </>
  );
}
