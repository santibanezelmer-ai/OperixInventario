import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zTextoOpt } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, tiene } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { periodoTexto } from "@/lib/format";
import { partesLocales } from "@/lib/zona";

const schema = z.object({
  anio: z.coerce.number().int().min(2000).max(2100), mes: z.coerce.number().int().min(1).max(12),
  accion: z.enum(["cerrar", "reabrir"]), motivo: zTextoOpt(1000).optional(), resolucion: zTextoOpt(100).optional(),
});

/** Cierre mensual: bloquea operaciones con fecha del período; la reapertura exige permiso especial, motivo y resolución. */
export const POST = ruta(async (req) => {
  const u = await requerirApi("admin.cierre", "admin.cierre_reabrir");
  const d = await cuerpo(req, schema);
  const hoy = partesLocales();
  if (d.anio * 12 + d.mes > hoy.anio * 12 + hoy.mes) throw new AppError("No se puede cerrar un período futuro");
  return prisma.$transaction(async (tx) => {
    const actual = await tx.cierreMensual.findUnique({ where: { anio_mes: { anio: d.anio, mes: d.mes } } });
    if (d.accion === "cerrar") {
      if (!tiene(u, "admin.cierre")) throw new AppError("Sin permiso para cerrar períodos", 403);
      if (actual?.estado === "CERRADO") throw new AppError("El período ya está cerrado", 409);
      // Orden cronológico: tras el primer cierre, sólo puede cerrarse el mes siguiente al último cerrado.
      const ultimo = await tx.cierreMensual.findFirst({ where: { estado: "CERRADO" }, orderBy: [{ anio: "desc" }, { mes: "desc" }] });
      if (ultimo) {
        const sig = ultimo.mes === 12 ? { anio: ultimo.anio + 1, mes: 1 } : { anio: ultimo.anio, mes: ultimo.mes + 1 };
        if (d.anio * 12 + d.mes < sig.anio * 12 + sig.mes) throw new AppError(`El período es anterior al último cierre (${periodoTexto(ultimo.anio, ultimo.mes)})`, 409);
        if (d.anio !== sig.anio || d.mes !== sig.mes) throw new AppError(`Primero debe cerrar ${periodoTexto(sig.anio, sig.mes)}`, 409);
      }
      const c = await tx.cierreMensual.upsert({ where: { anio_mes: { anio: d.anio, mes: d.mes } }, update: { estado: "CERRADO" }, create: { anio: d.anio, mes: d.mes, estado: "CERRADO" } });
      await tx.cierreEvento.create({ data: { cierreId: c.id, accion: "CIERRE", usuarioId: u.id, motivo: d.motivo ?? null } });
      await auditar(tx, u, "CIERRE", "CierreMensual", c.id, `Período ${periodoTexto(d.anio, d.mes)} cerrado`);
      return { mensaje: `${periodoTexto(d.anio, d.mes)} cerrado` };
    }
    if (!tiene(u, "admin.cierre_reabrir")) throw new AppError("La reapertura requiere autorización especial", 403);
    if (actual?.estado !== "CERRADO") throw new AppError("El período no está cerrado", 409);
    if (!d.motivo || !d.resolucion) throw new AppError("La reapertura exige motivo y N° de resolución o autorización");
    const posteriorCerrado = await tx.cierreMensual.findFirst({ where: { estado: "CERRADO", OR: [{ anio: { gt: d.anio } }, { anio: d.anio, mes: { gt: d.mes } }] } });
    if (posteriorCerrado) throw new AppError(`Primero debe reabrir ${periodoTexto(posteriorCerrado.anio, posteriorCerrado.mes)}`, 409);
    await tx.cierreMensual.update({ where: { id: actual.id }, data: { estado: "REABIERTO" } });
    await tx.cierreEvento.create({ data: { cierreId: actual.id, accion: "REAPERTURA", usuarioId: u.id, motivo: d.motivo, resolucion: d.resolucion } });
    await auditar(tx, u, "REAPERTURA", "CierreMensual", actual.id, `Período ${periodoTexto(d.anio, d.mes)} reabierto (resolución ${d.resolucion}): ${d.motivo}`);
    return { mensaje: `${periodoTexto(d.anio, d.mes)} reabierto` };
  });
});
