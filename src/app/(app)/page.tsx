import Link from "@/components/ui/enlace";
import { Package, Archive, Handshake, Boxes, AlertTriangle, TrendingDown, ClipboardList, Wallet } from "lucide-react";
import { prisma, Prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Kpi, Tarjeta, Badge, Vacio } from "@/components/ui/basicos";
import { Barras } from "@/components/ui/barras";
import { fmtCLP, fmtFechaHora, fmtNum, toNum, etiqueta, periodoTexto } from "@/lib/format";

export const metadata = { title: "Panel de control" };

export default async function Dashboard() {
  const u = await requerirPagina("dashboard.ver");
  const fc = u.centros ? { centroCostoId: { in: u.centros } } : {};
  const vigentes = { ...fc, situacion: { not: "DADO_DE_BAJA" as const } };
  const fb = u.centros ? { bodega: { centroCostoId: { in: u.centros } } } : {};

  const [totales, bajas, prestamo, atrasados, porClasif, porCentro, clasifs, centros, ultimosMov, ultimoProc, stock, criticosRaw, pendMov, pendSol, pendPrest, actividad] = await Promise.all([
    prisma.activo.aggregate({ where: vigentes, _count: true, _sum: { valorActualizado: true, depreciacionAcumulada: true } }),
    prisma.activo.count({ where: { ...fc, situacion: "DADO_DE_BAJA" } }),
    prisma.activo.count({ where: { ...fc, situacion: "EN_PRESTAMO" } }),
    prisma.prestamo.count({ where: { estado: "ENTREGADO", fechaDevolucionPrevista: { lt: new Date() }, activo: fc } }),
    prisma.activo.groupBy({ by: ["clasificacionId"], where: vigentes, _count: true }),
    prisma.activo.groupBy({ by: ["centroCostoId"], where: vigentes, _count: true, _sum: { valorActualizado: true } }),
    prisma.clasificacion.findMany({ select: { id: true, padreId: true, nombre: true, codigo: true } }),
    prisma.centroCosto.findMany({ select: { id: true, nombre: true } }),
    prisma.movimientoActivo.findMany({ where: { activo: fc }, orderBy: { fecha: "desc" }, take: 8, include: { activo: { select: { id: true, codigo: true, descripcion: true } }, centroDestino: { select: { nombre: true } } } }),
    prisma.procesoContable.findFirst({ where: { tipo: "DEPRECIACION", estado: "PROCESADO" }, orderBy: [{ anio: "desc" }, { mes: "desc" }] }),
    prisma.stockBodega.aggregate({ where: { ...fb, cantidad: { gt: 0 } }, _count: true }),
    prisma.$queryRaw<{ n: bigint; valor: number }[]>`SELECT COUNT(*) FILTER (WHERE COALESCE(s.stock_minimo, p.stock_minimo) > 0 AND s.cantidad <= COALESCE(s.stock_minimo, p.stock_minimo)) AS n,
        COALESCE(SUM(s.cantidad * s.costo_promedio),0)::float AS valor
      FROM stock_bodega s JOIN productos p ON p.id = s.producto_id JOIN bodegas b ON b.id = s.bodega_id
      WHERE p.activo AND b.activa ${u.centros ? Prisma.sql`AND b.centro_costo_id = ANY(${u.centros})` : Prisma.empty}`,
    prisma.solicitudMovimiento.count({ where: { estado: "PENDIENTE" } }),
    prisma.solicitudProducto.count({ where: { estado: { in: ["PENDIENTE", "APROBADA"] }, ...(u.centros ? { centroCostoId: { in: u.centros } } : {}) } }),
    prisma.prestamo.count({ where: { estado: { in: ["SOLICITADO", "APROBADO"] }, activo: fc } }),
    prisma.auditoria.findMany({ where: tiene(u, "admin.auditoria") ? {} : { usuarioId: u.id }, orderBy: { createdAt: "desc" }, take: 8, include: { usuario: { select: { nombre: true } } } }),
  ]);

  // Agrupar por clasificación de nivel 1 (grupo)
  const porId = new Map(clasifs.map((c) => [c.id, c]));
  const raiz = (id: number) => { let c = porId.get(id); while (c?.padreId) c = porId.get(c.padreId); return c; };
  const grupos = new Map<string, number>();
  for (const g of porClasif) { const r = raiz(g.clasificacionId); const k = r ? `${r.codigo} ${r.nombre}` : "Sin clasificar"; grupos.set(k, (grupos.get(k) ?? 0) + g._count); }
  const nombreCentro = new Map(centros.map((c) => [c.id, c.nombre]));
  const valor = toNum(totales._sum.valorActualizado);
  const dep = toNum(totales._sum.depreciacionAcumulada);
  const criticos = Number(criticosRaw[0]?.n ?? 0);
  const valorBodega = Number(criticosRaw[0]?.valor ?? 0);

  return (
    <>
      <Encabezado titulo={`Hola, ${u.nombre.split(" ")[0]}`} descripcion="Resumen del patrimonio, bodegas y operaciones en curso" modulo="dashboard" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Bienes registrados" valor={totales._count.toLocaleString("es-CL")} detalle={`Valor actualizado ${fmtCLP(valor)}`} icono={<Package className="size-5" />} href="/activos" />
        <Kpi titulo="Valor libro" valor={fmtCLP(valor - dep)} detalle={`Depreciación acumulada ${fmtCLP(dep)}`} icono={<Wallet className="size-5" />} tono="verde" href="/contabilidad" />
        <Kpi titulo="En préstamo" valor={prestamo} detalle={atrasados ? `${atrasados} con atraso` : "Sin atrasos"} icono={<Handshake className="size-5" />} tono={atrasados ? "rojo" : "violeta"} href="/prestamos" />
        <Kpi titulo="Dados de baja" valor={bajas} icono={<Archive className="size-5" />} tono="gris" href="/bajas" />
        <Kpi titulo="Productos con stock" valor={stock._count} detalle={`Existencias valorizadas ${fmtCLP(valorBodega)}`} icono={<Boxes className="size-5" />} href="/bodegas" />
        <Kpi titulo="Stock crítico" valor={criticos} detalle="Bajo o igual al mínimo" icono={<AlertTriangle className="size-5" />} tono={criticos ? "ambar" : "verde"} href="/bodegas?critico=1" />
        <Kpi titulo="Última depreciación" valor={ultimoProc ? periodoTexto(ultimoProc.anio, ultimoProc.mes) : "—"} detalle={ultimoProc ? `${fmtCLP(ultimoProc.totalMonto)} en ${ultimoProc.totalActivos} bienes` : "Sin procesos"} icono={<TrendingDown className="size-5" />} tono="azul" href="/contabilidad" />
        <Kpi titulo="Pendientes" valor={pendMov + pendSol + pendPrest} detalle={`${pendMov} movimientos · ${pendSol} solicitudes · ${pendPrest} préstamos`} icono={<ClipboardList className="size-5" />} tono="ambar" href="/movimientos?estado=PENDIENTE" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Bienes por clasificación (grupo)">
          <Barras datos={[...grupos.entries()].map(([etiqueta, valor]) => ({ etiqueta, valor })).sort((a, b) => b.valor - a.valor).slice(0, 10)} />
        </Tarjeta>
        <Tarjeta titulo="Bienes por centro de costo">
          <Barras datos={porCentro.map((c) => ({ etiqueta: nombreCentro.get(c.centroCostoId) ?? "—", valor: c._count, detalle: fmtCLP(c._sum.valorActualizado) })).sort((a, b) => b.valor - a.valor).slice(0, 10)} />
        </Tarjeta>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Últimos movimientos patrimoniales" acciones={<Link href="/movimientos" className="link text-sm">Ver todos</Link>} sinPadding>
          {ultimosMov.length === 0 ? <Vacio texto="Aún no hay movimientos" /> : (
            <ul className="divide-y divide-slate-100">
              {ultimosMov.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/activos/${m.activo.id}`} className="link text-sm">{m.activo.codigo}</Link>
                    <p className="truncate text-sm text-slate-600">{m.activo.descripcion}</p>
                    {m.centroDestino && <p className="text-xs text-slate-500">→ {m.centroDestino.nombre}</p>}
                  </div>
                  <div className="shrink-0 text-right"><Badge color="azul">{etiqueta(m.tipo)}</Badge><p className="mt-1 text-xs text-slate-500">{fmtFechaHora(m.fecha)}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        <Tarjeta titulo={tiene(u, "admin.auditoria") ? "Actividad reciente del sistema" : "Mi actividad reciente"} acciones={tiene(u, "admin.auditoria") ? <Link href="/admin/auditoria" className="link text-sm">Auditoría</Link> : null} sinPadding>
          {actividad.length === 0 ? <Vacio texto="Sin actividad registrada" /> : (
            <ul className="divide-y divide-slate-100">
              {actividad.map((a) => (
                <li key={String(a.id)} className="px-5 py-3">
                  <p className="text-sm text-slate-800">{a.descripcion}</p>
                  <p className="text-xs text-slate-500">{a.usuario?.nombre ?? "Sistema"} · {fmtFechaHora(a.createdAt)} · {a.accion}</p>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>
      <p className="mt-4 text-xs text-slate-400">Indicadores calculados sobre {u.centros ? `${fmtNum(u.centros.length)} centro(s) de costo asignados` : "todos los centros de costo"}.</p>
    </>
  );
}
