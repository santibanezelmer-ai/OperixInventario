import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Kpi, Vacio } from "@/components/ui/basicos";
import { Pestanas } from "@/components/ui/pestanas";
import { ApiButton } from "@/components/ui/formularios";
import { etiqueta, fmtFecha, fmtFechaHora } from "@/lib/format";

export const metadata = { title: "Campaña de inventario" };

export default async function Campana({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vista?: string }> }) {
  const u = await requerirPagina("inventario.ver", "inventario.capturar");
  const id = Number((await params).id) || 0;
  const vista = (await searchParams).vista ?? "faltantes";
  const c = await prisma.campanaInventario.findUnique({ where: { id }, include: { centros: { include: { centroCosto: true } } } });
  if (!c) notFound();
  const [esperados, encontrados, noReg, fuera, difs] = await Promise.all([
    prisma.campanaDetalle.count({ where: { campanaId: id } }),
    prisma.campanaDetalle.count({ where: { campanaId: id, encontrado: true } }),
    prisma.lecturaInventario.count({ where: { campanaId: id, tipo: "NO_REGISTRADO" } }),
    prisma.lecturaInventario.count({ where: { campanaId: id, tipo: "FUERA_DE_ALCANCE" } }),
    prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM campanas_detalle WHERE campana_id = ${id} AND encontrado AND ((centro_encontrado_id IS NOT NULL AND centro_encontrado_id <> centro_esperado_id) OR (ubicacion_encontrada_id IS NOT NULL AND ubicacion_esperada_id IS NOT NULL AND ubicacion_encontrada_id <> ubicacion_esperada_id))`,
  ]);
  const ubic = new Map((await prisma.ubicacion.findMany({ select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  const centrosN = new Map((await prisma.centroCosto.findMany({ select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));

  let filas: React.ReactNode = null;
  if (vista === "faltantes" || vista === "encontrados" || vista === "diferencias") {
    const det = await prisma.campanaDetalle.findMany({
      where: { campanaId: id, encontrado: vista !== "faltantes" },
      include: { activo: { select: { id: true, codigo: true, descripcion: true, responsable: { select: { nombre: true } } } } }, orderBy: { activo: { codigo: "asc" } }, take: 2000,
    });
    const lista = vista === "diferencias" ? det.filter((d) => (d.centroEncontradoId && d.centroEncontradoId !== d.centroEsperadoId) || (d.ubicacionEncontradaId && d.ubicacionEsperadaId && d.ubicacionEncontradaId !== d.ubicacionEsperadaId)) : det;
    filas = lista.length === 0 ? <Vacio /> : (
      <table className="tabla"><thead><tr><th>Código</th><th>Descripción</th><th>Responsable</th><th>Registrado en</th>{vista !== "faltantes" && <><th>Encontrado en</th><th>Estado físico</th><th>Lectura</th></>}</tr></thead>
        <tbody>{lista.map((d) => (
          <tr key={d.id}><td><Link className="link font-mono text-xs" href={`/activos/${d.activo.id}`}>{d.activo.codigo}</Link></td><td>{d.activo.descripcion}</td><td className="text-xs">{d.activo.responsable?.nombre ?? "—"}</td>
            <td className="text-xs">{centrosN.get(d.centroEsperadoId)}{d.ubicacionEsperadaId && ` · ${ubic.get(d.ubicacionEsperadaId)}`}</td>
            {vista !== "faltantes" && <><td className="text-xs">{d.centroEncontradoId ? centrosN.get(d.centroEncontradoId) : "—"}{d.ubicacionEncontradaId && ` · ${ubic.get(d.ubicacionEncontradaId)}`}</td><td>{d.estadoFisico ? <Badge valor={d.estadoFisico} /> : "—"}</td><td className="text-xs">{fmtFechaHora(d.fechaLectura)}{d.observacion && <p className="text-slate-500">{d.observacion}</p>}</td></>}
          </tr>
        ))}</tbody></table>
    );
  } else {
    const lect = await prisma.lecturaInventario.findMany({ where: { campanaId: id, tipo: vista === "noregistrados" ? "NO_REGISTRADO" : "FUERA_DE_ALCANCE" }, orderBy: { createdAt: "desc" }, include: { activo: { select: { id: true, codigo: true, descripcion: true, centroCosto: { select: { nombre: true } } } } } });
    filas = lect.length === 0 ? <Vacio /> : (
      <table className="tabla"><thead><tr><th>Código leído</th><th>Descripción</th><th>Lugar de lectura</th><th>Fecha</th></tr></thead>
        <tbody>{lect.map((l) => (
          <tr key={l.id}><td className="font-mono text-xs">{l.activo ? <Link className="link" href={`/activos/${l.activo.id}`}>{l.codigoLeido}</Link> : l.codigoLeido}</td><td>{l.activo ? `${l.activo.descripcion} (registrado en ${l.activo.centroCosto.nombre})` : l.descripcion}</td><td className="text-xs">{l.centroCostoId ? centrosN.get(l.centroCostoId) : "—"}{l.ubicacionId && ` · ${ubic.get(l.ubicacionId)}`}</td><td className="text-xs">{fmtFechaHora(l.createdAt)}</td></tr>
        ))}</tbody></table>
    );
  }

  return (
    <>
      <Encabezado titulo={`${c.codigo} · ${c.nombre}`} migas={<Link href="/inventario" className="link">Inventario físico</Link>} modulo="inventario"
        descripcion={`${c.centros.map((x) => x.centroCosto.nombre).join(", ")} · inicio ${fmtFecha(c.fechaInicio)}`}
        acciones={<>
          <Badge valor={c.estado} />
          {c.estado === "PLANIFICADA" && tiene(u, "inventario.gestionar") && <ApiButton url={`/api/inventario/${id}/iniciar`} className="btn-primario" confirmar="Al iniciar se toma la fotografía del inventario teórico de los centros incluidos. ¿Continuar?">Iniciar campaña</ApiButton>}
          {c.estado === "EN_CURSO" && tiene(u, "inventario.capturar") && <Link href={`/inventario/${id}/captura`} className="btn-primario">Capturar lecturas</Link>}
          {c.estado === "EN_CURSO" && tiene(u, "inventario.gestionar") && <ApiButton url={`/api/inventario/${id}/cerrar`} className="btn-secundario" confirmar="¿Cerrar la campaña? No se podrán registrar más lecturas.">Cerrar campaña</ApiButton>}
          {c.estado !== "PLANIFICADA" && <><a className="btn-secundario" href={`/api/reportes/inventario?formato=xlsx&campana=${id}`}>Excel</a><a className="btn-secundario" href={`/api/reportes/inventario?formato=pdf&campana=${id}`}>PDF</a></>}
        </>} />
      {c.descripcion && <p className="mb-4 text-sm text-slate-600">{c.descripcion}</p>}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Kpi titulo="Esperados" valor={esperados} />
        <Kpi titulo="Encontrados" valor={encontrados} tono="verde" detalle={esperados ? `${Math.round((encontrados / esperados) * 100)}%` : undefined} />
        <Kpi titulo="Faltantes" valor={esperados - encontrados} tono={esperados - encontrados ? "rojo" : "verde"} />
        <Kpi titulo="Con diferencias" valor={Number(difs[0]?.n ?? 0)} tono="ambar" detalle="Ubicación distinta" />
        <Kpi titulo="No registrados" valor={noReg} tono="violeta" />
        <Kpi titulo="Fuera de alcance" valor={fuera} tono="gris" />
      </div>
      <Pestanas activa={vista} items={[
        { clave: "faltantes", texto: "Faltantes", href: `?vista=faltantes` },
        { clave: "encontrados", texto: "Encontrados", href: `?vista=encontrados` },
        { clave: "diferencias", texto: "Diferencias de ubicación", href: `?vista=diferencias` },
        { clave: "noregistrados", texto: "No registrados", href: `?vista=noregistrados` },
        { clave: "fuera", texto: "Fuera de alcance", href: `?vista=fuera` },
      ]} />
      <section className="card overflow-x-auto">{filas}</section>
      <p className="mt-3 text-xs text-slate-500">Tipos de lectura: {["ENCONTRADO", "NO_REGISTRADO", "FUERA_DE_ALCANCE", "REPETIDO"].map(etiqueta).join(" · ")}</p>
    </>
  );
}
