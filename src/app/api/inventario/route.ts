import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zTexto, zTextoOpt, zFecha, zId } from "@/lib/api";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { folio } from "@/lib/correlativos";
import { auditar } from "@/lib/audit";
import { parseFecha } from "@/lib/periodos";

export const POST = ruta(async (req) => {
  const u = await requerirApi("inventario.gestionar");
  const d = await cuerpo(req, z.object({ nombre: zTexto(200), descripcion: zTextoOpt(1000), fechaInicio: zFecha, centroIds: z.array(zId).min(1, "Seleccione al menos un centro de costo") }));
  for (const c of d.centroIds) verificarCentro(u, c);
  const c = await prisma.$transaction(async (tx) => {
    const r = await tx.campanaInventario.create({
      data: { codigo: await folio(tx, "CAMPANA", "INV", 4), nombre: d.nombre, descripcion: d.descripcion, fechaInicio: parseFecha(d.fechaInicio), creadaPorId: u.id, centros: { create: [...new Set(d.centroIds)].map((centroCostoId) => ({ centroCostoId })) } },
    });
    await auditar(tx, u, "CREAR", "CampanaInventario", r.id, `Campaña de inventario ${r.codigo} ${r.nombre}`);
    return r;
  });
  return { id: c.id, mensaje: `Campaña ${c.codigo} creada` };
});
