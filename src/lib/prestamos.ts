import { prisma } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { folio } from "./correlativos";
import { registrarMovimiento } from "./activos";
import { notificar, usuariosConPermiso } from "./notificaciones";
import { verificarCentro, tiene, type UsuarioSesion } from "./auth";
import { fmtFechaHora } from "./format";

const ESTADOS_VIGENTES = ["SOLICITADO", "APROBADO", "ENTREGADO"] as const;

export interface DatosPrestamo { activoId: number; responsableId: number; motivo: string; fechaRetiro: Date; fechaDevolucionPrevista: Date }

/** Solicitud de préstamo: valida disponibilidad del bien y que no se cruce con otra reserva. */
export async function solicitarPrestamo(d: DatosPrestamo, u: UsuarioSesion) {
  if (d.fechaDevolucionPrevista <= d.fechaRetiro) throw new AppError("La devolución debe ser posterior al retiro");
  return prisma.$transaction(async (tx) => {
    const [a] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM activos WHERE id = ${d.activoId} FOR UPDATE`;
    if (!a) throw new AppError("Bien no encontrado", 404);
    const activo = await tx.activo.findUniqueOrThrow({ where: { id: d.activoId } });
    verificarCentro(u, activo.centroCostoId);
    if (!activo.prestable) throw new AppError("El bien no está habilitado para préstamo");
    if (activo.situacion === "DADO_DE_BAJA" || activo.situacion === "BAJA_SOLICITADA") throw new AppError("El bien está dado de baja o con baja solicitada");
    const cruce = await tx.prestamo.findFirst({
      where: { activoId: d.activoId, estado: { in: [...ESTADOS_VIGENTES] }, fechaRetiro: { lt: d.fechaDevolucionPrevista }, fechaDevolucionPrevista: { gt: d.fechaRetiro } },
    });
    if (cruce) throw new AppError(`El bien ya está reservado entre ${fmtFechaHora(cruce.fechaRetiro)} y ${fmtFechaHora(cruce.fechaDevolucionPrevista)} (${cruce.numero})`, 409);
    const resp = await tx.responsable.findUnique({ where: { id: d.responsableId } });
    if (!resp?.activo) throw new AppError("Responsable no válido");
    const p = await tx.prestamo.create({ data: { ...d, numero: await folio(tx, "prestamo", "PR"), solicitadoPorId: u.id } });
    await auditar(tx, u, "CREAR", "Prestamo", p.id, `Préstamo ${p.numero} solicitado para ${activo.codigo} a ${resp.nombre}`);
    const gestores = (await usuariosConPermiso(tx, ["prestamos.gestionar"], activo.centroCostoId)).filter((x) => x !== u.id);
    await notificar(tx, gestores, { clave: `prestamo-sol-${p.id}`, tipo: "PRESTAMO", titulo: `Solicitud de préstamo ${p.numero}`, mensaje: `${activo.codigo} ${activo.descripcion} — retiro ${fmtFechaHora(d.fechaRetiro)}`, enlace: "/prestamos?estado=SOLICITADO" });
    return p;
  });
}

export type AccionPrestamo = "aprobar" | "rechazar" | "entregar" | "devolver" | "anular";

export async function accionPrestamo(id: number, accion: AccionPrestamo, u: UsuarioSesion, datos: { observacion: string | null; estadoDevolucion?: "BUENO" | "REGULAR" | "MALO" | null }) {
  return prisma.$transaction(async (tx) => {
    const [fila] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM prestamos WHERE id = ${id} FOR UPDATE`;
    if (!fila) throw new AppError("Préstamo no encontrado", 404);
    const p = await tx.prestamo.findUniqueOrThrow({ where: { id }, include: { activo: true, responsable: true } });
    verificarCentro(u, p.activo.centroCostoId);
    const gestor = tiene(u, "prestamos.gestionar");
    const req = (estados: string[], msg: string) => { if (!estados.includes(p.estado)) throw new AppError(msg, 409); };
    const soloGestor = () => { if (!gestor) throw new AppError("No tiene permiso para gestionar préstamos", 403); };
    let data: Record<string, unknown> = {};
    let desc = "";
    switch (accion) {
      case "aprobar":
        soloGestor(); req(["SOLICITADO"], "Sólo se aprueban préstamos solicitados");
        data = { estado: "APROBADO", aprobadoPorId: u.id, observacionResolucion: datos.observacion }; desc = "aprobado"; break;
      case "rechazar":
        soloGestor(); req(["SOLICITADO", "APROBADO"], "El préstamo ya no puede rechazarse");
        if (!datos.observacion) throw new AppError("Indique el motivo del rechazo");
        data = { estado: "RECHAZADO", aprobadoPorId: u.id, observacionResolucion: datos.observacion }; desc = "rechazado"; break;
      case "anular":
        req(["SOLICITADO", "APROBADO"], "Sólo se anulan préstamos no entregados");
        if (!gestor && p.solicitadoPorId !== u.id) throw new AppError("Sólo el solicitante o un gestor puede anular", 403);
        data = { estado: "ANULADO", observacionResolucion: datos.observacion }; desc = "anulado"; break;
      case "entregar": {
        soloGestor(); req(["APROBADO"], "Debe aprobarse antes de entregar");
        if (p.activo.situacion !== "VIGENTE") throw new AppError(`El bien no está disponible (situación: ${p.activo.situacion.replace("_", " ").toLowerCase()})`, 409);
        await tx.activo.update({ where: { id: p.activoId }, data: { situacion: "EN_PRESTAMO" } });
        await registrarMovimiento(tx, { activoId: p.activoId, tipo: "PRESTAMO", usuarioId: u.id, centroOrigenId: p.activo.centroCostoId, responsableOrigenId: p.activo.responsableId, responsableDestinoId: p.responsableId, detalle: `Préstamo ${p.numero} entregado a ${p.responsable.nombre}. ${datos.observacion ?? ""}`.trim() });
        data = { estado: "ENTREGADO", fechaEntrega: new Date(), entregadoPorId: u.id, observacionEntrega: datos.observacion }; desc = "entregado"; break;
      }
      case "devolver": {
        soloGestor(); req(["ENTREGADO"], "Sólo se reciben préstamos entregados");
        const estadoDev = datos.estadoDevolucion ?? "BUENO";
        await tx.activo.update({ where: { id: p.activoId }, data: { situacion: "VIGENTE", estadoConservacion: estadoDev } });
        await registrarMovimiento(tx, { activoId: p.activoId, tipo: "DEVOLUCION_PRESTAMO", usuarioId: u.id, centroDestinoId: p.activo.centroCostoId, responsableOrigenId: p.responsableId, responsableDestinoId: p.activo.responsableId, detalle: `Devolución ${p.numero} (estado ${estadoDev.toLowerCase()}). ${datos.observacion ?? ""}`.trim() });
        data = { estado: "DEVUELTO", fechaDevolucion: new Date(), recibidoPorId: u.id, observacionDevolucion: datos.observacion, estadoDevolucion: estadoDev }; desc = "devuelto"; break;
      }
      default: throw new AppError("Acción no válida", 404);
    }
    await tx.prestamo.update({ where: { id }, data });
    await auditar(tx, u, accion.toUpperCase(), "Prestamo", id, `Préstamo ${p.numero} ${desc}`, { estado: p.estado }, data);
    if (p.solicitadoPorId !== u.id && ["aprobar", "rechazar"].includes(accion))
      await notificar(tx, [p.solicitadoPorId], { clave: `prestamo-${accion}-${id}`, tipo: "PRESTAMO", titulo: `Préstamo ${p.numero} ${desc}`, mensaje: `${p.activo.codigo} ${p.activo.descripcion}${datos.observacion ? ` — ${datos.observacion}` : ""}`, enlace: "/prestamos" });
    return { mensaje: `Préstamo ${p.numero} ${desc}` };
  });
}
