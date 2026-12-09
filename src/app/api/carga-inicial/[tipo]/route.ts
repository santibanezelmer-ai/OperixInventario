import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { validarCarga, confirmarCarga, type TipoCarga } from "@/lib/carga-inicial";
import { hoyDate, parseFecha } from "@/lib/periodos";

type Ctx = { params: Promise<{ tipo: string }> };

/** Carga inicial desde Excel: `accion=validar` (no graba) o `accion=confirmar` (todo o nada). */
export const POST = ruta<Ctx>(async (req, ctx) => {
  const { tipo } = await ctx.params;
  if (tipo !== "bienes" && tipo !== "existencias") throw new AppError("Tipo de carga no válido", 404);
  const u = tipo === "bienes" ? await requerirApi("activos.crear") : await requerirApi("bodegas.gestionar");
  if (tipo === "existencias" && !u.permisos.includes("bodegas.operar")) throw new AppError("Requiere permiso para registrar entradas de bodega", 403);
  const fd = await req.formData();
  const archivo = fd.get("archivo");
  if (!(archivo instanceof File)) throw new AppError("Seleccione un archivo Excel (.xlsx)");
  if (!/\.xlsx$/i.test(archivo.name)) throw new AppError("El archivo debe ser .xlsx (Excel 2007 o superior)");
  const f = String(fd.get("fecha") || "");
  const fecha = f ? parseFecha(f) : hoyDate();
  const buf = Buffer.from(await archivo.arrayBuffer());
  if (fd.get("accion") === "confirmar") return confirmarCarga(tipo as TipoCarga, buf, archivo.name.slice(0, 120), u, fecha);
  return validarCarga(tipo as TipoCarga, buf, u, fecha);
});
