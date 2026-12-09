import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { validarClasificacion, registrarMovimiento } from "@/lib/activos";
import { auditar } from "@/lib/audit";
import { asegurarPeriodoAbierto, parseFecha } from "@/lib/periodos";
import { schemaActivo } from "@/lib/schemas-activo";
import { toNum } from "@/lib/format";

export const GET = ruta(async (_req, ctx) => {
  const u = await requerirApi("activos.ver");
  const a = await prisma.activo.findUnique({ where: { id: await idParam(ctx) }, include: { centroCosto: true, ubicacion: true, responsable: true, clasificacion: true } });
  if (!a) throw new AppError("Bien no encontrado", 404);
  verificarCentro(u, a.centroCostoId);
  return a;
});

/** Edición de datos descriptivos. Centro y responsable sólo cambian mediante movimientos autorizados. */
export const PUT = ruta(async (req, ctx) => {
  const u = await requerirApi("activos.editar");
  const id = await idParam(ctx);
  const d = await cuerpo(req, schemaActivo.partial({ centroCostoId: true, cantidad: true }));
  return prisma.$transaction(async (tx) => {
    const antes = await tx.activo.findUnique({ where: { id } });
    if (!antes) throw new AppError("Bien no encontrado", 404);
    verificarCentro(u, antes.centroCostoId);
    if (antes.situacion === "DADO_DE_BAJA") throw new AppError("Un bien dado de baja no puede modificarse");
    const procesado = await tx.procesoDetalle.count({ where: { activoId: id, proceso: { estado: "PROCESADO" } } });
    const cambiaValores =
      parseFecha(d.fechaAdquisicion).getTime() !== antes.fechaAdquisicion.getTime() ||
      toNum(d.valorAdquisicion) !== toNum(antes.valorAdquisicion) ||
      toNum(d.valorResidual) !== toNum(antes.valorResidual) ||
      toNum(d.depreciacionAcumulada) !== toNum(antes.depreciacionAcumulada);
    if (cambiaValores) {
      // Cierre mensual: la fecha o los valores de un bien no cambian si afectan un período cerrado.
      await asegurarPeriodoAbierto(tx, antes.fechaAdquisicion);
      await asegurarPeriodoAbierto(tx, parseFecha(d.fechaAdquisicion));
    }
    if (procesado && cambiaValores)
      throw new AppError("El bien ya tiene procesos contables: la fecha y los valores no pueden modificarse (anule los procesos o registre un ajuste)");
    const { vidaUtilDefecto } = await validarClasificacion(tx, d.clasificacionId);
    const vida = d.vidaUtilMeses ?? vidaUtilDefecto ?? antes.vidaUtilMeses;
    const codigo = d.codigo?.trim().toUpperCase() || antes.codigo;
    if ((d.valorResidual ?? 0) > d.valorAdquisicion) throw new AppError("El valor residual no puede superar el valor de adquisición");
    const despues = await tx.activo.update({
      where: { id },
      data: {
        codigo, descripcion: d.descripcion, marca: d.marca, modelo: d.modelo, serie: d.serie,
        clasificacionId: d.clasificacionId, proveedorId: d.proveedorId, documentoId: d.documentoId,
        fechaAdquisicion: parseFecha(d.fechaAdquisicion), vidaUtilMeses: vida, depreciable: d.depreciable,
        estadoConservacion: d.estadoConservacion, prestable: d.prestable, observaciones: d.observaciones,
        ...(procesado ? {} : {
          valorAdquisicion: new Prisma.Decimal(d.valorAdquisicion), valorActualizado: new Prisma.Decimal(d.valorAdquisicion),
          valorResidual: new Prisma.Decimal(d.valorResidual ?? 0), depreciacionAcumulada: new Prisma.Decimal(d.depreciacionAcumulada ?? 0),
        }),
      },
    });
    if (toNum(despues.depreciacionAcumulada) > toNum(despues.valorActualizado) - toNum(despues.valorResidual))
      throw new AppError("La depreciación acumulada excede el monto depreciable");
    // Cambio de ubicación dentro del mismo centro de costo: permitido y registrado en el historial.
    if (d.ubicacionId !== undefined && d.ubicacionId !== antes.ubicacionId) {
      if (d.ubicacionId) {
        const ub = await tx.ubicacion.findUnique({ where: { id: d.ubicacionId } });
        if (!ub || ub.centroCostoId !== antes.centroCostoId) throw new AppError("La ubicación debe pertenecer al centro de costo actual del bien");
      }
      await tx.activo.update({ where: { id }, data: { ubicacionId: d.ubicacionId } });
      await registrarMovimiento(tx, { activoId: id, tipo: "CAMBIO_UBICACION", ubicacionOrigenId: antes.ubicacionId, ubicacionDestinoId: d.ubicacionId, centroOrigenId: antes.centroCostoId, centroDestinoId: antes.centroCostoId, usuarioId: u.id, detalle: "Cambio de ubicación dentro del centro de costo" });
    }
    await registrarMovimiento(tx, { activoId: id, tipo: "ACTUALIZACION", usuarioId: u.id, detalle: "Actualización de datos del bien" });
    await auditar(tx, u, "ACTUALIZAR", "Activo", id, `Modificación del bien ${despues.codigo}`, antes, despues);
    return { id, mensaje: "Cambios guardados" };
  });
});
