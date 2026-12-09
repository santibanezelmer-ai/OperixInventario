import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zTexto, zIdOpt, zBool, zActivo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";

const schemaClasif = z.object({
  codigo: z.string().trim().min(1).max(30).transform((s) => s.toUpperCase()),
  nombre: zTexto(150),
  padreId: zIdOpt,
  cuentaActivoId: zIdOpt,
  cuentaDepAcumId: zIdOpt,
  cuentaGastoDepId: zIdOpt,
  vidaUtilMeses: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().positive().max(1200).nullable()),
  depreciable: zBool,
  activa: zActivo,
});

export const GET = ruta(async () => {
  await requerirApi("activos.ver", "clasificador.gestionar");
  return { items: await prisma.clasificacion.findMany({ orderBy: { codigo: "asc" } }) };
});

export const POST = ruta(async (req) => {
  const u = await requerirApi("clasificador.gestionar");
  const d = await cuerpo(req, schemaClasif);
  let nivel = 1;
  if (d.padreId) {
    const p = await prisma.clasificacion.findUnique({ where: { id: d.padreId } });
    if (!p) throw new AppError("Clasificación superior no encontrada");
    if (p.nivel >= 4) throw new AppError("El clasificador admite un máximo de cuatro niveles");
    nivel = p.nivel + 1;
  }
  const c = await prisma.$transaction(async (tx) => {
    const r = await tx.clasificacion.create({ data: { ...d, nivel } });
    await auditar(tx, u, "CREAR", "Clasificacion", r.id, `Clasificación nivel ${nivel}: ${r.codigo} ${r.nombre}`, null, r);
    return r;
  });
  return { id: c.id, mensaje: "Clasificación creada" };
});
