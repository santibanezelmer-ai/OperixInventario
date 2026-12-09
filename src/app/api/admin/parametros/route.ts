import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { PARAMETROS_DEFECTO, obtenerParametros } from "@/lib/parametros";
import { normalizarRut } from "@/lib/rut";

const schema = z.record(z.string(), z.unknown());

/** Los formularios envían claves con punto como objetos anidados: se aplanan a "a.b". */
function aplanar(o: Record<string, unknown>, pre = ""): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    const c = pre ? `${pre}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(r, aplanar(v as Record<string, unknown>, c));
    else r[c] = String(v ?? "").slice(0, 500);
  }
  return r;
}

export const PUT = ruta(async (req) => {
  const u = await requerirApi("admin.parametros");
  const d = aplanar(await cuerpo(req, schema));
  const antes = await obtenerParametros();
  const cambios: Record<string, string> = {};
  for (const [k, v0] of Object.entries(d)) {
    if (!(k in PARAMETROS_DEFECTO)) continue;
    let v = v0.trim();
    if (k === "institucion.rut" && v) { const r = normalizarRut(v); if (!r) throw new AppError("RUT institucional inválido"); v = r; }
    if (/dias$/.test(k) && !/^\d{1,3}$/.test(v)) throw new AppError(`«${PARAMETROS_DEFECTO[k as keyof typeof PARAMETROS_DEFECTO].descripcion}» debe ser un número de días`);
    if (v !== antes[k]) cambios[k] = v;
  }
  await prisma.$transaction(async (tx) => {
    for (const [k, v] of Object.entries(cambios))
      await tx.parametroSistema.upsert({ where: { clave: k }, update: { valor: v }, create: { clave: k, valor: v, descripcion: PARAMETROS_DEFECTO[k as keyof typeof PARAMETROS_DEFECTO].descripcion } });
    if (Object.keys(cambios).length) await auditar(tx, u, "EDITAR", "ParametroSistema", null, `Parámetros modificados: ${Object.keys(cambios).join(", ")}`, Object.fromEntries(Object.keys(cambios).map((k) => [k, antes[k]])), cambios);
  });
  return { mensaje: Object.keys(cambios).length ? `${Object.keys(cambios).length} parámetro(s) actualizado(s)` : "Sin cambios" };
});
