import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { Pencil, QrCode, ArrowLeftRight, Archive, Handshake, Wrench, MessageSquare } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene, verificarCentroPagina } from "@/lib/auth";
import { arbolClasificaciones } from "@/lib/catalogos";
import { resolverCuentas } from "@/lib/contabilidad";
import { qrSvg, urlQR } from "@/lib/etiquetas";
import { EXTENSIONES_ACEPTADAS } from "@/lib/storage";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta, Vacio } from "@/components/ui/basicos";
import { Adjuntos } from "@/components/activos/adjuntos";
import { fmtCLP, fmtFecha, fmtFechaHora, etiqueta, toNum, periodoTexto } from "@/lib/format";

export const metadata = { title: "Ficha del bien" };

export default async function FichaActivo({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("activos.ver");
  const id = Number((await params).id) || 0;
  const a = await prisma.activo.findUnique({
    where: { id },
    include: {
      clasificacion: true, proveedor: true, documento: true, centroCosto: true, ubicacion: true, responsable: true,
      archivos: { orderBy: { createdAt: "desc" } },
      movimientos: { orderBy: { fecha: "desc" }, include: { centroOrigen: true, centroDestino: true, responsableOrigen: true, responsableDestino: true, ubicacionOrigen: true, ubicacionDestino: true, solicitud: { select: { numero: true } } } },
      prestamos: { orderBy: { createdAt: "desc" }, include: { responsable: true } },
      mantenciones: { orderBy: { fechaProgramada: "desc" }, include: { proveedor: true } },
      garantias: { orderBy: { fechaVencimiento: "desc" }, include: { proveedor: true } },
      procesoDetalles: { where: { proceso: { estado: "PROCESADO" } }, orderBy: { id: "desc" }, include: { proceso: true }, take: 36 },
    },
  });
  if (!a) notFound();
  verificarCentroPagina(u, a.centroCosto.id);
  const [arbol, cuentasDe, usuarios, auditoria, qr] = await Promise.all([
    arbolClasificaciones(), resolverCuentas(prisma), prisma.usuario.findMany({ select: { id: true, nombre: true } }),
    tiene(u, "admin.auditoria") ? prisma.auditoria.findMany({ where: { entidad: "Activo", entidadId: String(id) }, orderBy: { createdAt: "desc" }, take: 30, include: { usuario: true } }) : Promise.resolve([]),
    qrSvg(urlQR(a.codigo)),
  ]);
  const cuentas = cuentasDe(a.clasificacionId);
  const nombresCuentas = new Map((await prisma.cuentaContable.findMany({ where: { id: { in: [cuentas.activo, cuentas.depAcum, cuentas.gastoDep].filter((x): x is number => !!x) } } })).map((c) => [c.id, `${c.codigo} ${c.nombre}`]));
  const nombreUsuario = new Map(usuarios.map((x) => [x.id, x.nombre]));
  const libro = toNum(a.valorActualizado) - toNum(a.depreciacionAcumulada);
  const baja = a.situacion === "DADO_DE_BAJA";

  return (
    <>
      <Encabezado
        titulo={a.descripcion}
        migas={<><Link href="/activos" className="link">Bienes</Link> › <span className="font-mono">{a.codigo}</span></>}
        modulo="activos"
        acciones={<>
          {tiene(u, "etiquetas.imprimir") && <Link className="btn-secundario" href={`/etiquetas?ids=${a.id}`}><QrCode className="size-4" /> Etiqueta</Link>}
          {!baja && tiene(u, "activos.editar") && <Link className="btn-secundario" href={`/activos/${a.id}/editar`}><Pencil className="size-4" /> Editar</Link>}
          {!baja && tiene(u, "movimientos.solicitar") && <Link className="btn-secundario" href={`/movimientos/nueva?activo=${a.id}`}><ArrowLeftRight className="size-4" /> Traslado</Link>}
          {!baja && a.situacion !== "BAJA_SOLICITADA" && tiene(u, "bajas.solicitar") && <Link className="btn-secundario" href={`/movimientos/nueva?activo=${a.id}&tipo=BAJA`}><Archive className="size-4" /> Solicitar baja</Link>}
          {!baja && a.prestable && tiene(u, "prestamos.solicitar") && <Link className="btn-secundario" href={`/prestamos?activo=${a.id}`}><Handshake className="size-4" /> Préstamo</Link>}
          {!baja && tiene(u, "mantenciones.gestionar") && <Link className="btn-secundario" href={`/mantenciones?activo=${a.id}`}><Wrench className="size-4" /> Mantención</Link>}
          {tiene(u, "consultas.usar") && <Link className="btn-secundario" href={`/consultas?activo=${a.id}`}><MessageSquare className="size-4" /> Consulta</Link>}
        </>}
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <Tarjeta titulo="Datos generales" acciones={<><Badge valor={a.situacion} /><Badge valor={a.estadoConservacion} /></>}>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Dato label="Código interno"><span className="font-mono">{a.codigo}</span></Dato>
              <Dato label="Marca / modelo">{[a.marca, a.modelo].filter(Boolean).join(" / ") || "—"}</Dato>
              <Dato label="N° de serie">{a.serie || "—"}</Dato>
              <Dato label="Clasificación">{arbol.ruta(a.clasificacionId)}<span className="block text-xs text-slate-500">{a.clasificacion.codigo}</span></Dato>
              <Dato label="Centro de costo">{a.centroCosto.nombre}</Dato>
              <Dato label="Ubicación">{a.ubicacion?.nombre || "—"}</Dato>
              <Dato label="Responsable">{a.responsable ? `${a.responsable.nombre} (${a.responsable.rut})` : "—"}</Dato>
              <Dato label="Proveedor">{a.proveedor?.razonSocial || "—"}</Dato>
              <Dato label="Documento">{a.documento ? <Link className="link" href={`/compras/documentos/${a.documento.id}`}>{etiqueta(a.documento.tipo)} N° {a.documento.numero}</Link> : "—"}</Dato>
              <Dato label="Fecha de adquisición">{fmtFecha(a.fechaAdquisicion)}</Dato>
              <Dato label="Disponible para préstamo">{a.prestable ? "Sí" : "No"}</Dato>
              <Dato label="Registrado">{fmtFechaHora(a.createdAt)}{a.creadoPorId && <span className="block text-xs text-slate-500">por {nombreUsuario.get(a.creadoPorId)}</span>}</Dato>
              {a.observaciones && <div className="sm:col-span-2 lg:col-span-3"><Dato label="Observaciones">{a.observaciones}</Dato></div>}
              {baja && <>
                <Dato label="Fecha de baja">{fmtFecha(a.fechaBaja)}</Dato>
                <Dato label="Destino final">{etiqueta(a.destinoFinal)}{a.destinoFinalFecha && ` (${fmtFecha(a.destinoFinalFecha)})`}</Dato>
                <Dato label="Detalle destino">{a.destinoFinalDetalle || "Pendiente de ejecución"}</Dato>
              </>}
            </dl>
          </Tarjeta>

          <Tarjeta titulo="Valores contables">
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Dato label="Valor de adquisición">{fmtCLP(a.valorAdquisicion)}</Dato>
              <Dato label="Valor actualizado">{fmtCLP(a.valorActualizado)}</Dato>
              <Dato label="Depreciación acumulada">{fmtCLP(a.depreciacionAcumulada)}</Dato>
              <Dato label="Valor libro"><span className="font-semibold">{fmtCLP(libro)}</span></Dato>
              <Dato label="Vida útil">{a.vidaUtilMeses} meses</Dato>
              <Dato label="Valor residual">{fmtCLP(a.valorResidual)}</Dato>
              <Dato label="Depreciable">{a.depreciable ? "Sí" : "No"}</Dato>
              <Dato label="Cuenta del activo">{cuentas.activo ? nombresCuentas.get(cuentas.activo) : <span className="text-amber-700">Sin cuenta</span>}</Dato>
            </dl>
            {a.procesoDetalles.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="tabla">
                  <thead><tr><th>Período</th><th>Proceso</th><th className="text-right">Monto</th><th className="text-right">Dep. acumulada</th><th className="text-right">Valor actualizado</th></tr></thead>
                  <tbody>{a.procesoDetalles.map((d) => (
                    <tr key={d.id}><td>{periodoTexto(d.proceso.anio, d.proceso.mes)}</td><td>{etiqueta(d.proceso.tipo)}{toNum(d.porcentaje) ? ` (${toNum(d.porcentaje)}%)` : ""}</td><td className="text-right tabular-nums">{fmtCLP(d.monto)}</td><td className="text-right tabular-nums">{fmtCLP(d.depAcumNueva)}</td><td className="text-right tabular-nums">{fmtCLP(d.valorActNuevo)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="Registro audiovisual y documentos">
            <Adjuntos entidad="activo" entidadId={a.id} aceptar={EXTENSIONES_ACEPTADAS} puedeEditar={!baja && tiene(u, "activos.adjuntos")}
              archivos={a.archivos.map((f) => ({ id: f.id, nombre: f.nombreOriginal, categoria: f.categoria, mime: f.mime, tamano: f.tamano, descripcion: f.descripcion, fecha: fmtFecha(f.createdAt, false) }))} />
          </Tarjeta>

          <Tarjeta titulo="Historial patrimonial" sinPadding>
            {a.movimientos.length === 0 ? <Vacio /> : (
              <ol className="relative ml-5 border-l border-slate-200 py-2">
                {a.movimientos.map((m) => (
                  <li key={m.id} className="relative py-3 pr-5 pl-6">
                    <span className="absolute top-4.5 -left-[5px] size-2.5 rounded-full bg-marca-500 ring-4 ring-white" />
                    <div className="flex flex-wrap items-center gap-2"><Badge color="azul">{etiqueta(m.tipo)}</Badge><span className="text-xs text-slate-500">{fmtFechaHora(m.fecha)} · {m.usuarioId ? nombreUsuario.get(m.usuarioId) : "Sistema"}</span>{m.solicitud && <span className="text-xs text-slate-500">Solicitud {m.solicitud.numero}</span>}</div>
                    {m.detalle && <p className="mt-1 text-sm text-slate-700">{m.detalle}</p>}
                    {(m.centroOrigen || m.centroDestino) && m.centroOrigenId !== m.centroDestinoId && <p className="text-xs text-slate-600">Centro: {m.centroOrigen?.nombre ?? "—"} → {m.centroDestino?.nombre ?? "—"}</p>}
                    {(m.ubicacionOrigen || m.ubicacionDestino) && m.ubicacionOrigenId !== m.ubicacionDestinoId && <p className="text-xs text-slate-600">Ubicación: {m.ubicacionOrigen?.nombre ?? "—"} → {m.ubicacionDestino?.nombre ?? "—"}</p>}
                    {(m.responsableOrigen || m.responsableDestino) && m.responsableOrigenId !== m.responsableDestinoId && <p className="text-xs text-slate-600">Responsable: {m.responsableOrigen?.nombre ?? "—"} → {m.responsableDestino?.nombre ?? "—"}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Tarjeta>

          <div className="grid gap-5 lg:grid-cols-2">
            <Tarjeta titulo="Préstamos" sinPadding>
              {a.prestamos.length === 0 ? <Vacio texto="Sin préstamos" /> : (
                <ul className="divide-y divide-slate-100">{a.prestamos.map((p) => (
                  <li key={p.id} className="px-5 py-3 text-sm"><div className="flex justify-between gap-2"><span className="font-medium">{p.numero} · {p.responsable.nombre}</span><Badge valor={p.estado} /></div>
                    <p className="text-xs text-slate-500">{fmtFechaHora(p.fechaRetiro)} → {fmtFechaHora(p.fechaDevolucionPrevista)}{p.fechaDevolucion && ` · devuelto ${fmtFechaHora(p.fechaDevolucion)}`}</p></li>
                ))}</ul>
              )}
            </Tarjeta>
            <Tarjeta titulo="Mantenciones y garantías" sinPadding>
              {a.mantenciones.length + a.garantias.length === 0 ? <Vacio texto="Sin registros" /> : (
                <ul className="divide-y divide-slate-100">
                  {a.garantias.map((g) => (
                    <li key={`g${g.id}`} className="px-5 py-3 text-sm"><div className="flex justify-between gap-2"><Link href={`/mantenciones/garantias/${g.id}`} className="link font-medium">Garantía {g.proveedor?.razonSocial ?? ""}</Link><Badge color={g.fechaVencimiento < new Date() ? "gris" : "verde"}>{g.fechaVencimiento < new Date() ? "Vencida" : "Vigente"}</Badge></div><p className="text-xs text-slate-500">{fmtFecha(g.fechaInicio)} → {fmtFecha(g.fechaVencimiento)} · {g.cobertura}</p></li>
                  ))}
                  {a.mantenciones.map((m) => (
                    <li key={`m${m.id}`} className="px-5 py-3 text-sm"><div className="flex justify-between gap-2"><Link href={`/mantenciones/${m.id}`} className="link font-medium">{m.numero} · {etiqueta(m.tipo)}</Link><Badge valor={m.estado} /></div><p className="text-xs text-slate-500">{fmtFecha(m.fechaProgramada)} · {m.descripcion}{toNum(m.costo) > 0 && ` · ${fmtCLP(m.costo)}`}</p></li>
                  ))}
                </ul>
              )}
            </Tarjeta>
          </div>

          {auditoria.length > 0 && (
            <Tarjeta titulo="Registro de cambios (auditoría)" sinPadding>
              <ul className="divide-y divide-slate-100">{auditoria.map((x) => (
                <li key={String(x.id)} className="px-5 py-2.5 text-sm"><span className="text-slate-800">{x.descripcion}</span><span className="block text-xs text-slate-500">{x.accion} · {x.usuario?.nombre ?? "Sistema"} · {fmtFechaHora(x.createdAt)}</span></li>
              ))}</ul>
            </Tarjeta>
          )}
        </div>

        <aside className="space-y-5">
          <Tarjeta titulo="Código QR">
            <div className="mx-auto w-48 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="mt-3 text-center font-mono text-sm font-semibold">{a.codigo}</p>
            <p className="mt-1 text-center text-xs text-slate-500">Escanéelo con la cámara de un celular o tablet para abrir esta ficha.</p>
          </Tarjeta>
          <Tarjeta titulo="Cuentas contables">
            <dl className="space-y-3">
              <Dato label="Activo">{cuentas.activo ? nombresCuentas.get(cuentas.activo) : "—"}</Dato>
              <Dato label="Depreciación acumulada">{cuentas.depAcum ? nombresCuentas.get(cuentas.depAcum) : "—"}</Dato>
              <Dato label="Gasto por depreciación">{cuentas.gastoDep ? nombresCuentas.get(cuentas.gastoDep) : "—"}</Dato>
            </dl>
          </Tarjeta>
        </aside>
      </div>
    </>
  );
}
