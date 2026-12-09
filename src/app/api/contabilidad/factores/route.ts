import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zTextoOpt } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";

const schema = z.object({
  anio: z.coerce.number().int().min(1990).max(2200),
  fuente: zTextoOpt(300),
  porcentajes: z.array(z.preprocess((v) => (v === "" || v == null ? null : String(v).replace(",", ".")), z.coerce.number().min(-100).max(1000).nullable())).length(13),
});

/** Guarda los porcentajes de actualización del año (índice 0 = saldo inicial, 1..12 = meses). Vacío = no definido. */
export const POST = ruta(async (req) => {
  const u = await requerirApi("contabilidad.factores");
  const d = await cuerpo(req, schema);
  const procesado = await prisma.procesoContable.findFirst({ where: { tipo: "CORRECCION_MONETARIA", anio: d.anio, estado: "PROCESADO" } });
  if (procesado) throw new AppError(`La corrección monetaria ${d.anio} ya fue procesada; anule el proceso antes de modificar los factores`, 409);
  const antes = await prisma.factorCorreccion.findMany({ where: { anio: d.anio } });
  await prisma.$transaction(async (tx) => {
    for (let m = 0; m <= 12; m++) {
      const p = d.porcentajes[m];
      if (p === null) await tx.factorCorreccion.deleteMany({ where: { anio: d.anio, mesOrigen: m } });
      else await tx.factorCorreccion.upsert({
        where: { anio_mesOrigen: { anio: d.anio, mesOrigen: m } },
        create: { anio: d.anio, mesOrigen: m, porcentaje: new Prisma.Decimal(p), fuente: d.fuente },
        update: { porcentaje: new Prisma.Decimal(p), fuente: d.fuente },
      });
    }
    await auditar(tx, u, "ACTUALIZAR", "FactorCorreccion", d.anio, `Factores de corrección monetaria ${d.anio} actualizados`, antes, d);
  });
  return { mensaje: `Factores ${d.anio} guardados` };
});
