import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi, verificarCentro } from "@/lib/auth";
import { crearActivo } from "@/lib/activos";
import { parseFecha } from "@/lib/periodos";
import { schemaActivo } from "@/lib/schemas-activo";

export const POST = ruta(async (req) => {
  const u = await requerirApi("activos.crear");
  const d = await cuerpo(req, schemaActivo);
  verificarCentro(u, d.centroCostoId);
  if (d.cantidad > 1 && d.codigo) throw new AppError("Para registrar varios bienes iguales deje el código en blanco (se generan automáticamente)");
  if (d.cantidad > 1 && d.serie) throw new AppError("El número de serie es individual: registre los bienes con serie uno a uno");
  const ids = await prisma.$transaction(async (tx) => {
    const r: number[] = [];
    for (let i = 0; i < d.cantidad; i++) {
      const a = await crearActivo(tx, { ...d, fechaAdquisicion: parseFecha(d.fechaAdquisicion) }, u);
      r.push(a.id);
    }
    return r;
  }, { timeout: 120_000 });
  return { id: ids[0], ids, mensaje: ids.length > 1 ? `${ids.length} bienes registrados` : "Bien registrado correctamente" };
});
