import { prisma } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { folio } from "./correlativos";
import { registrarMovimiento, validarAsignacion } from "./activos";
import { asientoBaja } from "./contabilidad";
import { asegurarPeriodoAbierto, hoyDate } from "./periodos";
import { notificar, usuariosConPermiso } from "./notificaciones";
import { etiqueta } from "./format";
import type { UsuarioSesion } from "./auth";

export interface DatosSolicitud {
  tipo: "TRASLADO" | "CAMBIO_RESPONSABLE" | "BAJA";
  activoIds: number[];
  centroDestinoId?: number | null;
  ubicacionDestinoId?: number | null;
  responsableDestinoId?: number | null;
  destinoFinal?: "DONACION" | "REMATE" | "RECICLAJE" | "DESTRUCCION" | null;
  motivo: string;
}

export async function crearSolicitud(d: DatosSolicitud, u: UsuarioSesion) {
  const permiso = d.tipo === "BAJA" ? "bajas.solicitar" : "movimientos.solicitar";
  if (!u.permisos.includes(permiso)) throw new AppError("No tiene permisos para esta solicitud", 403);
  const ids = [...new Set(d.activoIds)];
  if (!ids.length) throw new AppError("Seleccione al menos un bien");
  if (d.tipo === "TRASLADO" && !d.centroDestinoId) throw new AppError("Indique el centro de costo de destino");
  if (d.tipo === "CAMBIO_RESPONSABLE" && !d.responsableDestinoId) throw new AppError("Indique el nuevo responsable");
  if (d.tipo === "BAJA" && !d.destinoFinal) throw new AppError("Indique el destino final propuesto (donación, remate, reciclaje o destrucción)");

  return prisma.$transaction(async (tx) => {
    const activos = await tx.activo.findMany({ where: { id: { in: ids } } });
    if (activos.length !== ids.length) throw new AppError("Uno o más bienes no existen");
    for (const a of activos) {
      if (u.centros && !u.centros.includes(a.centroCostoId)) throw new AppError(`Sin acceso al centro de costo del bien ${a.codigo}`, 403);
      if (a.situacion === "DADO_DE_BAJA") throw new AppError(`El bien ${a.codigo} ya fue dado de baja`);
      if (a.situacion === "BAJA_SOLICITADA") throw new AppError(`El bien ${a.codigo} tiene una baja en trámite`);
      if (a.situacion === "EN_PRESTAMO") throw new AppError(`El bien ${a.codigo} está en préstamo; regístrelo como devuelto primero`);
    }
    const pendientes = await tx.solicitudMovimientoDetalle.findMany({ where: { activoId: { in: ids }, solicitud: { estado: "PENDIENTE" } }, include: { activo: true, solicitud: true } });
    if (pendientes.length) throw new AppError(`El bien ${pendientes[0].activo.codigo} ya está en la solicitud pendiente ${pendientes[0].solicitud.numero}`);
    if (d.tipo === "TRASLADO") await validarAsignacion(tx, d.centroDestinoId!, d.ubicacionDestinoId, d.responsableDestinoId);
    if (d.tipo === "CAMBIO_RESPONSABLE") await validarAsignacion(tx, activos[0].centroCostoId, null, d.responsableDestinoId);

    const s = await tx.solicitudMovimiento.create({
      data: {
        numero: await folio(tx, "SOL_MOV", d.tipo === "BAJA" ? "SBJ" : "STR"), tipo: d.tipo, motivo: d.motivo,
        centroDestinoId: d.tipo === "TRASLADO" ? d.centroDestinoId : null,
        ubicacionDestinoId: d.tipo === "TRASLADO" ? d.ubicacionDestinoId : null,
        responsableDestinoId: d.tipo === "BAJA" ? null : d.responsableDestinoId,
        destinoFinal: d.tipo === "BAJA" ? d.destinoFinal : null,
        solicitanteId: u.id,
        detalles: { create: ids.map((activoId) => ({ activoId })) },
      },
    });
    if (d.tipo === "BAJA") await tx.activo.updateMany({ where: { id: { in: ids } }, data: { situacion: "BAJA_SOLICITADA" } });
    await auditar(tx, u, "SOLICITAR", "SolicitudMovimiento", s.id, `Solicitud ${s.numero} de ${etiqueta(d.tipo).toLowerCase()} (${ids.length} bienes)`, null, d);
    const aprobadores = await usuariosConPermiso(tx, [d.tipo === "BAJA" ? "bajas.aprobar" : "movimientos.aprobar"], activos[0].centroCostoId);
    await notificar(tx, aprobadores.filter((x) => x !== u.id), {
      clave: `solmov:${s.id}`, tipo: "SOLICITUD", titulo: `Solicitud ${s.numero} pendiente de aprobación`,
      mensaje: `${etiqueta(d.tipo)} de ${ids.length} bien(es) solicitada por ${u.nombre}`, enlace: d.tipo === "BAJA" ? "/bajas" : "/movimientos?estado=PENDIENTE",
    });
    return s;
  });
}

export async function resolverSolicitud(id: number, accion: "aprobar" | "rechazar" | "anular", u: UsuarioSesion, observacion: string | null, resolucionNumero: string | null) {
  return prisma.$transaction(async (tx) => {
    const s = await tx.solicitudMovimiento.findUnique({ where: { id }, include: { detalles: { include: { activo: true } } } });
    if (!s) throw new AppError("Solicitud no encontrada", 404);
    if (s.estado !== "PENDIENTE") throw new AppError("La solicitud ya fue resuelta");
    const permisoAprobar = s.tipo === "BAJA" ? "bajas.aprobar" : "movimientos.aprobar";
    if (accion === "anular") {
      if (s.solicitanteId !== u.id && !u.permisos.includes(permisoAprobar)) throw new AppError("Sólo el solicitante puede anular la solicitud", 403);
    } else {
      if (!u.permisos.includes(permisoAprobar)) throw new AppError("No tiene permisos para resolver esta solicitud", 403);
      if (s.solicitanteId === u.id && u.rolCodigo !== "ADMIN") throw new AppError("Por control interno, no puede aprobar o rechazar su propia solicitud");
      if (accion === "rechazar" && !observacion) throw new AppError("Indique el motivo del rechazo");
      for (const d of s.detalles) if (u.centros && !u.centros.includes(d.activo.centroCostoId)) throw new AppError(`Sin acceso al centro del bien ${d.activo.codigo}`, 403);
    }
    const estado = accion === "aprobar" ? "APROBADA" : accion === "rechazar" ? "RECHAZADA" : "ANULADA";
    if (accion === "aprobar") {
      const hoy = hoyDate();
      await asegurarPeriodoAbierto(tx, hoy);
      if (s.tipo === "BAJA" && !resolucionNumero) throw new AppError("Indique el número de resolución o acto administrativo que autoriza la baja");
      for (const { activo: a } of s.detalles) {
        if (s.tipo === "TRASLADO") {
          await tx.activo.update({ where: { id: a.id }, data: { centroCostoId: s.centroDestinoId!, ubicacionId: s.ubicacionDestinoId, responsableId: s.responsableDestinoId ?? a.responsableId } });
          await registrarMovimiento(tx, { activoId: a.id, tipo: "TRASLADO", solicitudId: s.id, usuarioId: u.id, centroOrigenId: a.centroCostoId, centroDestinoId: s.centroDestinoId, ubicacionOrigenId: a.ubicacionId, ubicacionDestinoId: s.ubicacionDestinoId, responsableOrigenId: a.responsableId, responsableDestinoId: s.responsableDestinoId ?? a.responsableId, detalle: s.motivo });
        } else if (s.tipo === "CAMBIO_RESPONSABLE") {
          await tx.activo.update({ where: { id: a.id }, data: { responsableId: s.responsableDestinoId } });
          await registrarMovimiento(tx, { activoId: a.id, tipo: "CAMBIO_RESPONSABLE", solicitudId: s.id, usuarioId: u.id, centroOrigenId: a.centroCostoId, centroDestinoId: a.centroCostoId, responsableOrigenId: a.responsableId, responsableDestinoId: s.responsableDestinoId, detalle: s.motivo });
        } else {
          await asientoBaja(tx, a.id, hoy, u.id);
          await tx.activo.update({ where: { id: a.id }, data: { situacion: "DADO_DE_BAJA", fechaBaja: hoy, destinoFinal: s.destinoFinal } });
          await registrarMovimiento(tx, { activoId: a.id, tipo: "BAJA", solicitudId: s.id, usuarioId: u.id, centroOrigenId: a.centroCostoId, detalle: `Baja aprobada (resolución ${resolucionNumero}). Destino propuesto: ${etiqueta(s.destinoFinal)}. ${observacion ?? ""}`.trim() });
        }
      }
    } else if (s.tipo === "BAJA") {
      await tx.activo.updateMany({ where: { id: { in: s.detalles.map((d) => d.activoId) }, situacion: "BAJA_SOLICITADA" }, data: { situacion: "VIGENTE" } });
    }
    await tx.solicitudMovimiento.update({ where: { id }, data: { estado, resolutorId: u.id, fechaResolucion: new Date(), observacionResolucion: observacion, resolucionNumero } });
    await auditar(tx, u, accion.toUpperCase(), "SolicitudMovimiento", id, `Solicitud ${s.numero} ${estado.toLowerCase()}`, { estado: s.estado }, { estado, observacion, resolucionNumero });
    if (s.solicitanteId !== u.id)
      await notificar(tx, [s.solicitanteId], { clave: `solmov-res:${s.id}`, tipo: "SOLICITUD", titulo: `Solicitud ${s.numero} ${estado.toLowerCase()}`, mensaje: observacion ?? `Resuelta por ${u.nombre}`, enlace: s.tipo === "BAJA" ? "/bajas" : "/movimientos" });
    return { mensaje: `Solicitud ${estado.toLowerCase()}` };
  }, { timeout: 120_000 });
}
