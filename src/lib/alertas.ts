import { prisma } from "./db";
import { notificar, usuariosConPermiso } from "./notificaciones";
import { parametro } from "./parametros";
import { fmtFecha, fmtNum } from "./format";
import { hoyDate } from "./periodos";

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** Genera alertas automáticas (idempotente por día gracias a la clave única). */
export async function generarAlertas() {
  const hoy = hoyDate();
  const clave = dia(hoy);
  let total = 0;

  // 1) Stock crítico
  const criticos = await prisma.$queryRaw<{ bodega_id: number; bodega: string; centro: number; producto_id: number; codigo: string; nombre: string; cantidad: number; minimo: number }[]>`
    SELECT s.bodega_id, b.nombre AS bodega, b.centro_costo_id AS centro, p.id AS producto_id, p.codigo, p.nombre,
           s.cantidad::float AS cantidad, COALESCE(s.stock_minimo, p.stock_minimo)::float AS minimo
    FROM stock_bodega s JOIN productos p ON p.id = s.producto_id JOIN bodegas b ON b.id = s.bodega_id
    WHERE p.activo AND b.activa AND COALESCE(s.stock_minimo, p.stock_minimo) > 0 AND s.cantidad <= COALESCE(s.stock_minimo, p.stock_minimo)`;
  for (const c of criticos) {
    const us = await usuariosConPermiso(prisma, ["bodegas.operar"], c.centro);
    total += await notificar(prisma, us, {
      clave: `stock:${c.bodega_id}:${c.producto_id}:${clave}`, tipo: "STOCK_CRITICO",
      titulo: `Stock crítico: ${c.codigo}`, mensaje: `${c.nombre} en ${c.bodega}: ${fmtNum(c.cantidad)} (mínimo ${fmtNum(c.minimo)})`,
      enlace: `/bodegas/stock?bodega=${c.bodega_id}`,
    });
  }

  // 2) Garantías por vencer
  const diasG = Number(await parametro("alertas.garantia_dias")) || 30;
  const limiteG = new Date(hoy.getTime() + diasG * 86400_000);
  const garantias = await prisma.garantia.findMany({
    where: { fechaVencimiento: { gte: hoy, lte: limiteG }, activo: { situacion: { not: "DADO_DE_BAJA" } } },
    include: { activo: { select: { id: true, codigo: true, descripcion: true, centroCostoId: true } } },
  });
  for (const g of garantias) {
    const us = await usuariosConPermiso(prisma, ["mantenciones.gestionar"], g.activo.centroCostoId);
    total += await notificar(prisma, us, {
      clave: `garantia:${g.id}`, tipo: "GARANTIA",
      titulo: `Garantía por vencer: ${g.activo.codigo}`, mensaje: `${g.activo.descripcion} — vence el ${fmtFecha(g.fechaVencimiento)}`,
      enlace: `/activos/${g.activo.id}`,
    });
  }

  // 3) Préstamos atrasados
  const atrasados = await prisma.prestamo.findMany({
    where: { estado: "ENTREGADO", fechaDevolucionPrevista: { lt: new Date() } },
    include: { activo: { select: { codigo: true, descripcion: true, centroCostoId: true } }, responsable: { select: { nombre: true } } },
  });
  for (const p of atrasados) {
    const us = await usuariosConPermiso(prisma, ["prestamos.gestionar"], p.activo.centroCostoId);
    total += await notificar(prisma, [...us, p.solicitadoPorId], {
      clave: `prestamo-atraso:${p.id}:${clave}`, tipo: "PRESTAMO_ATRASADO",
      titulo: `Préstamo atrasado ${p.numero}`, mensaje: `${p.activo.codigo} ${p.activo.descripcion} — ${p.responsable.nombre}, debía devolverse el ${fmtFecha(p.fechaDevolucionPrevista, false)}`,
      enlace: `/prestamos?estado=ATRASADO`,
    });
  }

  // 4) Mantenciones próximas o vencidas
  const diasM = Number(await parametro("alertas.mantencion_dias")) || 7;
  const mants = await prisma.mantencion.findMany({
    where: { estado: "PROGRAMADA", fechaProgramada: { lte: new Date(hoy.getTime() + diasM * 86400_000) } },
    include: { activo: { select: { id: true, codigo: true, centroCostoId: true } } },
  });
  for (const m of mants) {
    const us = await usuariosConPermiso(prisma, ["mantenciones.gestionar"], m.activo.centroCostoId);
    const vencida = m.fechaProgramada < hoy;
    total += await notificar(prisma, us, {
      clave: `mantencion:${m.id}:${vencida ? "vencida" : "proxima"}`, tipo: "MANTENCION",
      titulo: `${vencida ? "Mantención vencida" : "Mantención próxima"}: ${m.activo.codigo}`,
      mensaje: `${m.numero} (${m.tipo.toLowerCase()}) programada para el ${fmtFecha(m.fechaProgramada)}`,
      enlace: `/mantenciones`,
    });
  }

  await prisma.parametroSistema.upsert({
    where: { clave: "alertas.ultima_ejecucion" },
    create: { clave: "alertas.ultima_ejecucion", valor: new Date().toISOString(), descripcion: "Última generación de alertas (automático)" },
    update: { valor: new Date().toISOString() },
  });
  return { generadas: total, stockCritico: criticos.length, garantias: garantias.length, atrasados: atrasados.length, mantenciones: mants.length};
}

/** Ejecuta las alertas si pasó más de una hora desde la última ejecución (respaldo al cron). */
export async function generarAlertasSiCorresponde() {
  const p = await prisma.parametroSistema.findUnique({ where: { clave: "alertas.ultima_ejecucion" } });
  if (p && Date.now() - new Date(p.valor).getTime() < 3600_000) return;
  await generarAlertas().catch((e) => console.error("[alertas]", e));
}
