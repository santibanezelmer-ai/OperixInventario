import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { folio } from "./correlativos";
import { registrarMovimientoBodega } from "./bodega";
import { notificar, usuariosConPermiso } from "./notificaciones";
import { verificarCentro, tiene, type UsuarioSesion } from "./auth";
import { hoyDate } from "./periodos";
import { toNum } from "./format";

/** Solicitud en línea de productos fungibles desde un centro de costo a una bodega. */
export async function crearSolicitudProducto(d: { centroCostoId: number; bodegaId: number; observacion: string | null; items: { productoId: number; cantidad: number }[] }, u: UsuarioSesion) {
  verificarCentro(u, d.centroCostoId);
  if (!d.items.length) throw new AppError("Agregue al menos un producto");
  if (new Set(d.items.map((i) => i.productoId)).size !== d.items.length) throw new AppError("Hay productos repetidos");
  return prisma.$transaction(async (tx) => {
    const b = await tx.bodega.findUnique({ where: { id: d.bodegaId } });
    if (!b?.activa) throw new AppError("Bodega no válida");
    const s = await tx.solicitudProducto.create({
      data: {
        numero: await folio(tx, "sol_producto", "SP"), centroCostoId: d.centroCostoId, bodegaId: d.bodegaId, observacion: d.observacion, solicitanteId: u.id,
        detalles: { create: d.items.map((i) => ({ productoId: i.productoId, cantidadSolicitada: new Prisma.Decimal(i.cantidad) })) },
      },
    });
    await auditar(tx, u, "CREAR", "SolicitudProducto", s.id, `Solicitud ${s.numero} a bodega ${b.codigo} (${d.items.length} productos)`);
    await notificar(tx, (await usuariosConPermiso(tx, ["solicitudes.atender"], b.centroCostoId)).filter((x) => x !== u.id),
      { clave: `solprod-${s.id}`, tipo: "SOLICITUD", titulo: `Nueva solicitud de productos ${s.numero}`, mensaje: `${d.items.length} producto(s) para bodega ${b.nombre}`, enlace: `/solicitudes/${s.id}` });
    return s;
  });
}

export type AccionSolicitud = "aprobar" | "rechazar" | "anular" | "despachar";

export async function accionSolicitudProducto(id: number, accion: AccionSolicitud, u: UsuarioSesion, d: { respuesta: string | null; entregas?: { detalleId: number; cantidad: number }[] }) {
  return prisma.$transaction(async (tx) => {
    const [f] = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM solicitudes_producto WHERE id = ${id} FOR UPDATE`;
    if (!f) throw new AppError("Solicitud no encontrada", 404);
    const s = await tx.solicitudProducto.findUniqueOrThrow({ where: { id }, include: { bodega: true, detalles: { include: { producto: true } } } });
    const abierta = s.estado === "PENDIENTE" || s.estado === "APROBADA";
    if (!abierta) throw new AppError("La solicitud ya fue resuelta", 409);
    const atender = () => {
      if (!tiene(u, "solicitudes.atender")) throw new AppError("No tiene permiso para atender solicitudes", 403);
      verificarCentro(u, s.bodega.centroCostoId);
    };
    let estado: "APROBADA" | "RECHAZADA" | "ANULADA" | "ENTREGADA" | "ENTREGA_PARCIAL";
    if (accion === "anular") {
      if (s.solicitanteId !== u.id && !tiene(u, "solicitudes.atender")) throw new AppError("Sólo el solicitante puede anular la solicitud", 403);
      estado = "ANULADA";
    } else if (accion === "aprobar") {
      atender(); if (s.estado !== "PENDIENTE") throw new AppError("La solicitud ya fue aprobada", 409); estado = "APROBADA";
    } else if (accion === "rechazar") {
      atender(); if (!d.respuesta) throw new AppError("Indique el motivo del rechazo"); estado = "RECHAZADA";
    } else {
      atender();
      const entregas = new Map((d.entregas ?? []).map((e) => [e.detalleId, e.cantidad]));
      const items: { productoId: number; cantidad: number }[] = [];
      let completo = true;
      for (const det of s.detalles) {
        const c = entregas.get(det.id) ?? 0;
        if (c < 0) throw new AppError("Cantidades inválidas");
        if (c > toNum(det.cantidadSolicitada) + 1e-9) throw new AppError(`No puede entregar más de lo solicitado de ${det.producto.nombre}`);
        if (c < toNum(det.cantidadSolicitada) - 1e-9) completo = false;
        if (c > 0) {
          items.push({ productoId: det.productoId, cantidad: c });
          await tx.solicitudProductoDetalle.update({ where: { id: det.id }, data: { cantidadEntregada: new Prisma.Decimal(c) } });
        }
      }
      if (!items.length) throw new AppError("Indique al menos una cantidad a entregar (o rechace la solicitud)");
      await registrarMovimientoBodega(tx, { tipo: "SALIDA", bodegaId: s.bodegaId, centroCostoDestinoId: s.centroCostoId, solicitudId: s.id, fecha: hoyDate(), observacion: `Despacho solicitud ${s.numero}${d.respuesta ? `: ${d.respuesta}` : ""}`.slice(0, 500), items }, u);
      estado = completo ? "ENTREGADA" : "ENTREGA_PARCIAL";
    }
    await tx.solicitudProducto.update({ where: { id }, data: { estado, respuesta: d.respuesta, ...(accion !== "anular" ? { atendidaPorId: u.id, fechaRespuesta: new Date() } : {}) } });
    await auditar(tx, u, accion.toUpperCase(), "SolicitudProducto", id, `Solicitud ${s.numero}: ${estado.toLowerCase()}`, { estado: s.estado }, { estado, respuesta: d.respuesta });
    if (s.solicitanteId !== u.id)
      await notificar(tx, [s.solicitanteId], { clave: `solprod-${accion}-${id}`, tipo: "SOLICITUD", titulo: `Solicitud ${s.numero}: ${estado.replace("_", " ").toLowerCase()}`, mensaje: d.respuesta ?? `Bodega ${s.bodega.nombre}`, enlace: `/solicitudes/${id}` });
    return { mensaje: `Solicitud ${s.numero}: ${estado.replace("_", " ").toLowerCase()}` };
  }, { timeout: 30_000 });
}

/** Usuarios que pueden ver una consulta. */
export function puedeVerConsulta(u: UsuarioSesion, c: { creadaPorId: number; tipo: string; centroOrigenId: number | null; centroDestinoId: number | null }) {
  if (c.creadaPorId === u.id || !u.centros) return true;
  if (c.tipo === "CONSULTA_INVENTARIO" && tiene(u, "consultas.gestionar")) return !c.centroOrigenId || u.centros.includes(c.centroOrigenId);
  return [c.centroOrigenId, c.centroDestinoId].some((x) => x != null && u.centros!.includes(x));
}

export async function crearConsulta(d: { tipo: "CONSULTA_INVENTARIO" | "COMUNICACION_CENTROS"; asunto: string; mensaje: string; centroOrigenId: number | null; centroDestinoId: number | null; activoId: number | null; solicitudMovId?: number | null }, u: UsuarioSesion) {
  if (d.centroOrigenId) verificarCentro(u, d.centroOrigenId);
  if (d.tipo === "COMUNICACION_CENTROS" && !d.centroDestinoId) throw new AppError("Seleccione el centro de destino");
  if (d.tipo === "CONSULTA_INVENTARIO") d.centroDestinoId = null;
  return prisma.$transaction(async (tx) => {
    if (d.activoId) {
      const a = await tx.activo.findUnique({ where: { id: d.activoId } });
      if (!a) throw new AppError("Bien no encontrado");
      verificarCentro(u, a.centroCostoId);
    }
    if (d.solicitudMovId) {
      // Consulta dentro del flujo de un traslado o baja (3.3.7).
      const sm = await tx.solicitudMovimiento.findUnique({ where: { id: d.solicitudMovId }, select: { detalles: { select: { activo: { select: { centroCostoId: true } } } } } });
      if (!sm) throw new AppError("Solicitud de movimiento no encontrada");
      const centros = [...new Set(sm.detalles.map((x) => x.activo.centroCostoId))];
      for (const c of centros) verificarCentro(u, c);
      d.centroOrigenId ??= centros[0] ?? null;
    }
    const c = await tx.consulta.create({ data: { numero: await folio(tx, "consulta", "CQ"), tipo: d.tipo, asunto: d.asunto, centroOrigenId: d.centroOrigenId, centroDestinoId: d.centroDestinoId, activoId: d.activoId, solicitudMovId: d.solicitudMovId ?? null, creadaPorId: u.id, mensajes: { create: { autorId: u.id, mensaje: d.mensaje } } } });
    await auditar(tx, u, "CREAR", "Consulta", c.id, `Consulta ${c.numero}: ${d.asunto}`);
    const dest = d.tipo === "CONSULTA_INVENTARIO" ? await usuariosConPermiso(tx, ["consultas.gestionar"], d.centroOrigenId) : await usuariosConPermiso(tx, ["consultas.usar"], d.centroDestinoId);
    await notificar(tx, dest.filter((x) => x !== u.id), { clave: `consulta-${c.id}`, tipo: "CONSULTA", titulo: `Nueva consulta ${c.numero}`, mensaje: d.asunto, enlace: `/consultas/${c.id}` });
    return c;
  });
}

export async function responderConsulta(id: number, mensaje: string | null, cerrar: boolean, u: UsuarioSesion) {
  return prisma.$transaction(async (tx) => {
    const c = await tx.consulta.findUnique({ where: { id }, include: { mensajes: { select: { autorId: true } } } });
    if (!c || !puedeVerConsulta(u, c)) throw new AppError("Consulta no encontrada", 404);
    if (c.estado === "CERRADA") throw new AppError("La consulta está cerrada", 409);
    if (!mensaje && !cerrar) throw new AppError("Escriba un mensaje");
    const nuevo = mensaje ? await tx.consultaMensaje.create({ data: { consultaId: id, autorId: u.id, mensaje } }) : null;
    const estado = cerrar ? "CERRADA" : c.creadaPorId === u.id ? "ABIERTA" : "RESPONDIDA";
    await tx.consulta.update({ where: { id }, data: { estado } });
    await auditar(tx, u, cerrar ? "CERRAR" : "RESPONDER", "Consulta", id, `Consulta ${c.numero}: ${cerrar ? "cerrada" : "nuevo mensaje"}`);
    const participantes = [c.creadaPorId, ...c.mensajes.map((m) => m.autorId)].filter((x) => x !== u.id);
    await notificar(tx, participantes, { clave: `consulta-${id}-${nuevo ? `m${nuevo.id}` : "cerrada"}`, tipo: "CONSULTA", titulo: `Consulta ${c.numero} ${cerrar ? "cerrada" : "respondida"}`, mensaje: (mensaje ?? c.asunto).slice(0, 200), enlace: `/consultas/${id}` });
    return { mensaje: cerrar ? "Consulta cerrada" : "Mensaje enviado" };
  });
}
