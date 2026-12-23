import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zIdOpt, zTextoOpt, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { insertarLote, porLotes } from "@/lib/lotes";
import { auditar } from "@/lib/audit";
import { extraerCodigo } from "@/lib/schemas-activo";

type Ctx = { params: Promise<{ id: string; accion: string }> };

const schemaLectura = z.object({
  codigo: z.string().trim().max(200).default(""),
  centroCostoId: zIdOpt, ubicacionId: zIdOpt,
  estadoFisico: z.preprocess((v) => (v === "" ? null : v), z.enum(["BUENO", "REGULAR", "MALO"]).nullable().optional()),
  observacion: zTextoOpt(500).optional(),
  noRegistrado: z.boolean().optional(),
  descripcion: zTextoOpt(500).optional(),
  dispositivo: zTextoOpt(200).optional(),
});

export const POST = ruta<Ctx>(async (req, ctx) => {
  const { id: idS, accion } = await ctx.params;
  const id = await idParam(ctx);
  const camp = await prisma.campanaInventario.findUnique({ where: { id }, include: { centros: true } });
  if (!camp) throw new AppError("Campaña no encontrada", 404);
  const centrosCamp = camp.centros.map((c) => c.centroCostoId);

  if (accion === "iniciar") {
    const u = await requerirApi("inventario.gestionar");
    if (camp.estado !== "PLANIFICADA") throw new AppError("La campaña ya fue iniciada");
    return prisma.$transaction(async (tx) => {
      const activos = await tx.activo.findMany({ where: { centroCostoId: { in: centrosCamp }, situacion: { not: "DADO_DE_BAJA" } }, select: { id: true, centroCostoId: true, ubicacionId: true } });
      await porLotes(activos, (l) => insertarLote(tx, "campanas_detalle", l.map((a) => ({ campanaId: id, activoId: a.id, centroEsperadoId: a.centroCostoId, ubicacionEsperadaId: a.ubicacionId }))));
      await tx.campanaInventario.update({ where: { id }, data: { estado: "EN_CURSO" } });
      await auditar(tx, u, "INICIAR", "CampanaInventario", id, `Inicio de campaña ${camp.codigo}: ${activos.length} bienes esperados`);
      return { mensaje: `Campaña iniciada con ${activos.length} bienes esperados` };
    }, { timeout: 120_000 });
  }

  if (accion === "cerrar") {
    const u = await requerirApi("inventario.gestionar");
    if (camp.estado !== "EN_CURSO") throw new AppError("Sólo pueden cerrarse campañas en curso");
    await prisma.campanaInventario.update({ where: { id }, data: { estado: "CERRADA", fechaCierre: new Date(), cerradaPorId: u.id, fechaFin: new Date() } });
    const r = await prisma.campanaDetalle.groupBy({ by: ["encontrado"], where: { campanaId: id }, _count: true });
    await auditar(prisma, u, "CERRAR", "CampanaInventario", id, `Cierre de campaña ${camp.codigo}`, null, r);
    return { mensaje: "Campaña cerrada. Los resultados quedan disponibles para informes." };
  }

  if (accion === "lectura") {
    const u = await requerirApi("inventario.capturar");
    if (camp.estado !== "EN_CURSO") throw new AppError("La campaña no está en curso");
    const d = await cuerpo(req, schemaLectura);
    if (d.centroCostoId) { verificarCentro(u, d.centroCostoId); if (!centrosCamp.includes(d.centroCostoId)) throw new AppError("El centro de costo no pertenece a la campaña"); }
    if (d.ubicacionId) {
      const ub = await prisma.ubicacion.findUnique({ where: { id: d.ubicacionId } });
      if (!ub || (d.centroCostoId && ub.centroCostoId !== d.centroCostoId)) throw new AppError("Ubicación no válida para el centro indicado");
    }
    const base = { campanaId: id, codigoLeido: d.codigo || "(sin código)", centroCostoId: d.centroCostoId, ubicacionId: d.ubicacionId, usuarioId: u.id, dispositivo: d.dispositivo };

    if (d.noRegistrado) {
      if (!d.descripcion) throw new AppError("Describa el bien no registrado");
      await prisma.lecturaInventario.create({ data: { ...base, tipo: "NO_REGISTRADO", descripcion: d.descripcion } });
      return { resultado: "NO_REGISTRADO", mensaje: "Bien no registrado anotado para regularización" };
    }
    const codigo = extraerCodigo(d.codigo);
    if (!codigo) throw new AppError("Código vacío");
    const activo = await prisma.activo.findUnique({ where: { codigo }, select: { id: true, codigo: true, descripcion: true, centroCostoId: true, ubicacionId: true, centroCosto: { select: { nombre: true } }, ubicacion: { select: { nombre: true } } } });
    if (!activo) {
      await prisma.lecturaInventario.create({ data: { ...base, tipo: "NO_REGISTRADO", descripcion: d.descripcion ?? `Código ${codigo} sin registro en el sistema` } });
      return { resultado: "NO_REGISTRADO", codigo, mensaje: `El código ${codigo} no existe en el sistema` };
    }
    const det = await prisma.campanaDetalle.findUnique({ where: { campanaId_activoId: { campanaId: id, activoId: activo.id } } });
    if (!det) {
      await prisma.lecturaInventario.create({ data: { ...base, tipo: "FUERA_DE_ALCANCE", activoId: activo.id } });
      return { resultado: "FUERA_DE_ALCANCE", activo, mensaje: `${activo.codigo} pertenece a ${activo.centroCosto.nombre}, fuera del alcance de la campaña` };
    }
    if (det.encontrado) {
      await prisma.lecturaInventario.create({ data: { ...base, tipo: "REPETIDO", activoId: activo.id } });
      return { resultado: "REPETIDO", activo, mensaje: `${activo.codigo} ya había sido inventariado` };
    }
    await prisma.$transaction([
      prisma.campanaDetalle.update({ where: { id: det.id }, data: { encontrado: true, fechaLectura: new Date(), leidoPorId: u.id, centroEncontradoId: d.centroCostoId ?? null, ubicacionEncontradaId: d.ubicacionId ?? null, estadoFisico: d.estadoFisico ?? null, observacion: d.observacion ?? null } }),
      prisma.lecturaInventario.create({ data: { ...base, tipo: "ENCONTRADO", activoId: activo.id } }),
    ]);
    const difiere = (d.centroCostoId && d.centroCostoId !== det.centroEsperadoId) || (d.ubicacionId && det.ubicacionEsperadaId && d.ubicacionId !== det.ubicacionEsperadaId);
    return { resultado: "ENCONTRADO", activo, difiere: !!difiere, mensaje: difiere ? `${activo.codigo} encontrado en una ubicación distinta a la registrada` : `${activo.codigo} encontrado` };
  }

  throw new AppError("Acción no válida", 404);
});
