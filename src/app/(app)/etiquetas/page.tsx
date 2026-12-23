import Link from "@/components/ui/enlace";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { whereActivos, type FiltrosActivo } from "@/lib/filtros-activos";
import { qrSvg, barrasSvg, urlQR } from "@/lib/etiquetas";
import { obtenerParametros } from "@/lib/parametros";
import { Encabezado } from "@/components/ui/encabezado";
import { BotonImprimir } from "./imprimir";

export const metadata = { title: "Etiquetas" };
const TAM = { s: { w: 50, h: 25, qr: 19 }, m: { w: 70, h: 35, qr: 27 }, l: { w: 100, h: 50, qr: 40 } } as const;

export default async function Etiquetas({ searchParams }: { searchParams: Promise<FiltrosActivo & { ids?: string; tam?: string; barras?: string }> }) {
  const u = await requerirPagina("etiquetas.imprimir");
  const sp = await searchParams;
  const tam = TAM[(sp.tam as keyof typeof TAM) ?? "m"] ?? TAM.m;
  const conBarras = sp.barras !== "0";
  const ids = sp.ids?.split(",").map(Number).filter((n) => n > 0);
  const where = ids?.length ? { AND: [await whereActivos({}, u), { id: { in: ids } }] } : await whereActivos({ situacion: "ACTIVOS", ...sp }, u);
  const hayFiltro = !!(ids?.length || sp.q || sp.centro || sp.clasificacion || sp.responsable || sp.ubicacion);
  const [activos, params] = await Promise.all([
    hayFiltro ? prisma.activo.findMany({ where, orderBy: { codigo: "asc" }, take: 500, select: { id: true, codigo: true, descripcion: true, centroCosto: { select: { nombre: true } } } }) : Promise.resolve([]),
    obtenerParametros(),
  ]);
  const etiquetas = await Promise.all(activos.map(async (a) => ({ ...a, qr: await qrSvg(urlQR(a.codigo)), barras: conBarras ? barrasSvg(a.codigo) : "" })));
  const centros = await prisma.centroCosto.findMany({ where: u.centros ? { id: { in: u.centros } } : {}, orderBy: { codigo: "asc" } });

  return (
    <>
      <div className="no-print">
        <Encabezado titulo="Etiquetas QR y código de barras" descripcion="Genere etiquetas imprimibles para identificar bienes con la cámara de cualquier dispositivo" modulo="etiquetas" acciones={etiquetas.length > 0 && <BotonImprimir />} />
        <form className="card card-body mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input name="q" defaultValue={sp.q} className="input lg:col-span-2" placeholder="Código o descripción" />
          <select name="centro" defaultValue={sp.centro ?? ""} className="input"><option value="">Centro de costo…</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
          <input name="ids" defaultValue={sp.ids} className="input" placeholder="IDs (opcional, separados por coma)" />
          <select name="tam" defaultValue={sp.tam ?? "m"} className="input"><option value="s">Pequeña 50×25 mm</option><option value="m">Mediana 70×35 mm</option><option value="l">Grande 100×50 mm</option></select>
          <select name="barras" defaultValue={sp.barras ?? "1"} className="input"><option value="1">QR + código de barras</option><option value="0">Sólo QR</option></select>
          <div className="flex gap-2 lg:col-span-6 lg:justify-end"><Link href="/etiquetas" className="btn-fantasma">Limpiar</Link><button className="btn-primario">Generar</button></div>
        </form>
        {!hayFiltro && <p className="card card-body text-sm text-slate-600">Indique un filtro (centro de costo, búsqueda o IDs) para generar las etiquetas. También puede abrir esta página desde el listado de bienes o la ficha de un bien.</p>}
        {hayFiltro && <p className="mb-3 text-sm text-slate-600">{etiquetas.length} etiqueta(s){activos.length === 500 && " (máximo 500 por impresión)"}. Configure la impresora a escala 100 % y sin márgenes.</p>}
      </div>
      <div className="flex flex-wrap gap-[2mm] bg-white">
        {etiquetas.map((e) => (
          <div key={e.id} className="flex items-center gap-[2mm] overflow-hidden rounded-[1.5mm] border border-slate-400 p-[1.5mm] text-black" style={{ width: `${tam.w}mm`, height: `${tam.h}mm`, breakInside: "avoid" }}>
            <div className="shrink-0 [&_svg]:size-full" style={{ width: `${tam.qr}mm`, height: `${tam.qr}mm` }} dangerouslySetInnerHTML={{ __html: e.qr }} />
            <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch">
              <p className="truncate text-[6pt] font-semibold uppercase">{params["institucion.nombre"] || "Inventario institucional"}</p>
              <p className="font-mono text-[9pt] leading-tight font-bold">{e.codigo}</p>
              <p className="line-clamp-2 text-[6pt] leading-tight">{e.descripcion}</p>
              {e.barras && <div className="h-[5mm] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: e.barras }} />}
              <p className="truncate text-[5pt]">{params["etiquetas.texto_pie"]}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
