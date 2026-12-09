import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { folio } from "./correlativos";
import { registrarMovimiento } from "./activos";
import { verificarCentro, type UsuarioSesion } from "./auth";

export interface DatosMantencion {
  activoId: number; tipo: "PREVENTIVA" | "CORRECTIVA"; fechaProgramada: Date; proveedorId: number | null;
  descripcion: string; enGarantia: boolean; periodicidadMeses: number | null;
}

async function activoOperable(activoId: number, u: UsuarioSesion) {
  const a = await prisma.activo.findUnique({ where: { id: activoId } });
  if (!a) throw new AppError("Bien no encontrado", 404);
  verificarCentro(u, a.centroCostoId);
  if (a.situacion === "DADO_DE_BAJA") throw new AppError("El bien está dado de baja");
  return a;
}

export async function crearMantencion(d: DatosMantencion, u: UsuarioSesion) {
  const a = await activoOperable(d.activoId, u);
  if (d.tipo === "CORRECTIVA") d.periodicidadMeses = null;
  return prisma.$transaction(async (tx) => {
    const m = await tx.mantencion.create({ data: { ...d, numero: await folio(tx, "mantencion", "MT"), registradoPorId: u.id } });
    await auditar(tx, u, "CREAR", "Mantencion", m.id, `Mantención ${m.numero} (${d.tipo.toLowerCase()}) programada para ${a.codigo}`);
    return m;
  });
}

export type AccionMantencion = "iniciar" | "completar" | "anular";

export async function accionMantencion(id: number, accion: AccionMantencion, u: UsuarioSesion, d: { diagnostico?: string | null; solucion?: string | null; costo?: number; observacion?: string | null; proximaFecha?: Date | null }) {
  return prisma.$transaction(async (tx) => {
    const [f] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM mantenciones WHERE id = ${id} FOR UPDATE`;
    if (!f) throw new AppError("Mantención no encontrada", 404);
    const m = await tx.mantencion.findUniqueOrThrow({ where: { id }, include: { activo: true } });
    verificarCentro(u, m.activo.centroCostoId);
    let data: Prisma.MantencionUncheckedUpdateInput = {};
    let desc = "";
    if (accion === "iniciar") {
      if (m.estado !== "PROGRAMADA") throw new AppError("Sólo se inician mantenciones programadas", 409);
      if (m.activo.situacion === "EN_PRESTAMO") throw new AppError("El bien está prestado; registre su devolución antes de enviarlo a mantención", 409);
      if (m.activo.situacion === "DADO_DE_BAJA") throw new AppError("El bien está dado de baja", 409);
      if (m.activo.situacion === "VIGENTE") await tx.activo.update({ where: { id: m.activoId }, data: { situacion: "EN_MANTENCION" } });
      await registrarMovimiento(tx, { activoId: m.activoId, tipo: "INGRESO_MANTENCION", usuarioId: u.id, centroOrigenId: m.activo.centroCostoId, detalle: `${m.numero}: ${m.descripcion}`.slice(0, 1000) });
      data = { estado: "EN_CURSO", fechaInicio: new Date() }; desc = "iniciada";
    } else if (accion === "completar") {
      if (m.estado !== "EN_CURSO" && m.estado !== "PROGRAMADA") throw new AppError("La mantención no está pendiente", 409);
      if (m.activo.situacion === "EN_MANTENCION") await tx.activo.update({ where: { id: m.activoId }, data: { situacion: "VIGENTE" } });
      if (m.estado === "EN_CURSO") await registrarMovimiento(tx, { activoId: m.activoId, tipo: "SALIDA_MANTENCION", usuarioId: u.id, centroDestinoId: m.activo.centroCostoId, detalle: `${m.numero} completada. ${d.solucion ?? ""}`.trim().slice(0, 1000) });
      data = { estado: "COMPLETADA", fechaInicio: m.fechaInicio ?? new Date(), fechaTermino: new Date(), diagnostico: d.diagnostico ?? null, solucion: d.solucion ?? null, costo: new Prisma.Decimal(d.costo ?? 0) };
      desc = "completada";
      if (m.tipo === "PREVENTIVA" && m.periodicidadMeses) {
        const base = d.proximaFecha ?? new Date(Date.UTC(m.fechaProgramada.getUTCFullYear(), m.fechaProgramada.getUTCMonth() + m.periodicidadMeses, m.fechaProgramada.getUTCDate()));
        const sig = await tx.mantencion.create({ data: { numero: await folio(tx, "mantencion", "MT"), activoId: m.activoId, tipo: "PREVENTIVA", fechaProgramada: base, proveedorId: m.proveedorId, descripcion: m.descripcion, periodicidadMeses: m.periodicidadMeses, registradoPorId: u.id } });
        desc += ` y programada la siguiente (${sig.numero})`;
      }
    } else {
      if (m.estado !== "PROGRAMADA" && m.estado !== "EN_CURSO") throw new AppError("La mantención no puede anularse", 409);
      if (!d.observacion) throw new AppError("Indique el motivo de la anulación");
      if (m.estado === "EN_CURSO") {
        if (m.activo.situacion === "EN_MANTENCION") await tx.activo.update({ where: { id: m.activoId }, data: { situacion: "VIGENTE" } });
        await registrarMovimiento(tx, { activoId: m.activoId, tipo: "SALIDA_MANTENCION", usuarioId: u.id, centroDestinoId: m.activo.centroCostoId, detalle: `${m.numero} anulada: ${d.observacion}`.slice(0, 1000) });
      }
      data = { estado: "ANULADA", solucion: `Anulada: ${d.observacion}`.slice(0, 1000) }; desc = "anulada";
    }
    await tx.mantencion.update({ where: { id }, data });
    await auditar(tx, u, accion.toUpperCase(), "Mantencion", id, `Mantención ${m.numero} ${desc}`, { estado: m.estado }, data);
    return { mensaje: `Mantención ${m.numero} ${desc}` };
  });
}

export interface DatosGarantia { activoId: number; proveedorId: number | null; fechaInicio: Date; fechaVencimiento: Date; cobertura: string; numeroDocumento: string | null }

export async function guardarGarantia(id: number | null, d: DatosGarantia, u: UsuarioSesion) {
  if (d.fechaVencimiento < d.fechaInicio) throw new AppError("El vencimiento debe ser posterior al inicio");
  await activoOperable(d.activoId, u);
  return prisma.$transaction(async (tx) => {
    if (id) {
      const antes = await tx.garantia.findUnique({ where: { id } });
      if (!antes) throw new AppError("Garantía no encontrada", 404);
      const g = await tx.garantia.update({ where: { id }, data: d });
      await auditar(tx, u, "EDITAR", "Garantia", id, "Garantía modificada", antes, g);
      return g;
    }
    const g = await tx.garantia.create({ data: d });
    await auditar(tx, u, "CREAR", "Garantia", g.id, `Garantía registrada (vence ${d.fechaVencimiento.toISOString().slice(0, 10)})`);
    return g;
  });
}
