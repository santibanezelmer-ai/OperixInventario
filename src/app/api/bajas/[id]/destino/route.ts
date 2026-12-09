import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, idParam, zFecha, zTexto } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { registrarMovimiento } from "@/lib/activos";
import { auditar } from "@/lib/audit";
import { parseFecha } from "@/lib/periodos";
import { etiqueta } from "@/lib/format";

/** Registra la ejecución del destino final de un bien dado de baja. */
export const POST = ruta(async (req, ctx) => {
  const u = await requerirApi("bajas.aprobar");
  const id = await idParam(ctx);
  const d = await cuerpo(req, z.object({ destinoFinal: z.enum(["DONACION", "REMATE", "RECICLAJE", "DESTRUCCION"]), fecha: zFecha, detalle: zTexto(500) }));
  return prisma.$transaction(async (tx) => {
    const a = await tx.activo.findUnique({ where: { id } });
    if (!a) throw new AppError("Bien no encontrado", 404);
    verificarCentro(u, a.centroCostoId);
    if (a.situacion !== "DADO_DE_BAJA") throw new AppError("Sólo los bienes dados de baja pueden registrar destino final");
    const fecha = parseFecha(d.fecha);
    if (a.fechaBaja && fecha < a.fechaBaja) throw new AppError("La fecha del destino final no puede ser anterior a la baja");
    await tx.activo.update({ where: { id }, data: { destinoFinal: d.destinoFinal, destinoFinalFecha: fecha, destinoFinalDetalle: d.detalle } });
    await registrarMovimiento(tx, { activoId: id, tipo: "DESTINO_FINAL", usuarioId: u.id, detalle: `${etiqueta(d.destinoFinal)}: ${d.detalle}` });
    await auditar(tx, u, "ACTUALIZAR", "Activo", id, `Destino final ${etiqueta(d.destinoFinal)} registrado para ${a.codigo}`, { destinoFinal: a.destinoFinal }, d);
    return { mensaje: "Destino final registrado" };
  });
});
