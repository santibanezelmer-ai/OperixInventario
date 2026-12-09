import { asegurarPeriodoAbierto } from "./periodos";
import { Prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { folio } from "./correlativos";
import { parametro } from "./parametros";
import type { UsuarioSesion } from "./auth";

export async function generarCodigoActivo(tx: Tx): Promise<string> {
  const prefijo = ((await parametro("activos.prefijo")) || "ACT").toUpperCase();
  // Evita colisión con códigos ingresados manualmente.
  for (let i = 0; i < 50; i++) {
    const c = await folio(tx, `ACTIVO_${prefijo}`, prefijo, 6);
    if (!(await tx.activo.findUnique({ where: { codigo: c }, select: { id: true } }))) return c;
  }
  throw new AppError("No fue posible generar un código único", 500);
}

/** Valida la clasificación (nivel 4) y obtiene la vida útil por defecto. */
export async function validarClasificacion(tx: Tx, id: number) {
  const c = await tx.clasificacion.findUnique({ where: { id } });
  if (!c || !c.activa) throw new AppError("Clasificación no válida");
  if (c.nivel !== 4) throw new AppError("Los bienes deben asociarse a una clasificación de nivel 4 (tipo de bien)");
  let vida = c.vidaUtilMeses;
  let padreId = c.padreId;
  while (vida == null && padreId) {
    const p = await tx.clasificacion.findUnique({ where: { id: padreId } });
    vida = p?.vidaUtilMeses ?? null;
    padreId = p?.padreId ?? null;
  }
  return { clasificacion: c, vidaUtilDefecto: vida };
}

/** Valida coherencia entre centro de costo, ubicación y responsable. */
export async function validarAsignacion(tx: Tx, centroCostoId: number, ubicacionId?: number | null, responsableId?: number | null) {
  const cc = await tx.centroCosto.findUnique({ where: { id: centroCostoId } });
  if (!cc?.activo) throw new AppError("Centro de costo no válido o inactivo");
  if (ubicacionId) {
    const ub = await tx.ubicacion.findUnique({ where: { id: ubicacionId } });
    if (!ub || ub.centroCostoId !== centroCostoId) throw new AppError("La ubicación no pertenece al centro de costo seleccionado");
  }
  if (responsableId) {
    const r = await tx.responsable.findUnique({ where: { id: responsableId } });
    if (!r?.activo) throw new AppError("Responsable no válido o inactivo");
  }
}

/** Registra un movimiento en el historial patrimonial del bien. */
export async function registrarMovimiento(
  tx: Tx,
  datos: Omit<Prisma.MovimientoActivoUncheckedCreateInput, "id">,
) {
  return tx.movimientoActivo.create({ data: datos });
}

export interface DatosActivo {
  codigo?: string | null;
  descripcion: string;
  marca?: string | null;
  modelo?: string | null;
  serie?: string | null;
  clasificacionId: number;
  proveedorId?: number | null;
  documentoId?: number | null;
  documentoLineaId?: number | null;
  fechaAdquisicion: Date;
  valorAdquisicion: number;
  valorResidual?: number;
  depreciacionAcumulada?: number;
  vidaUtilMeses?: number | null;
  depreciable?: boolean;
  centroCostoId: number;
  ubicacionId?: number | null;
  responsableId?: number | null;
  estadoConservacion?: "BUENO" | "REGULAR" | "MALO";
  prestable?: boolean;
  observaciones?: string | null;
}

export async function crearActivo(tx: Tx, d: DatosActivo, u: UsuarioSesion, origen = "registro manual") {
  // Cierre mensual: no se registran altas con fecha en un período cerrado.
  await asegurarPeriodoAbierto(tx, d.fechaAdquisicion);
  const { clasificacion, vidaUtilDefecto } = await validarClasificacion(tx, d.clasificacionId);
  await validarAsignacion(tx, d.centroCostoId, d.ubicacionId, d.responsableId);
  const vida = d.vidaUtilMeses ?? vidaUtilDefecto;
  if (!vida || vida <= 0) throw new AppError("Indique la vida útil en meses (la clasificación no define una por defecto)");
  if ((d.valorResidual ?? 0) > d.valorAdquisicion) throw new AppError("El valor residual no puede superar el valor de adquisición");
  if ((d.depreciacionAcumulada ?? 0) > d.valorAdquisicion - (d.valorResidual ?? 0))
    throw new AppError("La depreciación acumulada inicial excede el monto depreciable");
  const codigo = d.codigo?.trim().toUpperCase() || (await generarCodigoActivo(tx));
  const a = await tx.activo.create({
    data: {
      codigo, descripcion: d.descripcion, marca: d.marca, modelo: d.modelo, serie: d.serie,
      clasificacionId: d.clasificacionId, proveedorId: d.proveedorId, documentoId: d.documentoId, documentoLineaId: d.documentoLineaId,
      fechaAdquisicion: d.fechaAdquisicion, valorAdquisicion: new Prisma.Decimal(d.valorAdquisicion),
      valorActualizado: new Prisma.Decimal(d.valorAdquisicion), valorResidual: new Prisma.Decimal(d.valorResidual ?? 0),
      depreciacionAcumulada: new Prisma.Decimal(d.depreciacionAcumulada ?? 0), vidaUtilMeses: vida,
      depreciable: d.depreciable ?? clasificacion.depreciable, centroCostoId: d.centroCostoId, ubicacionId: d.ubicacionId,
      responsableId: d.responsableId, estadoConservacion: d.estadoConservacion ?? "BUENO", prestable: d.prestable ?? false,
      observaciones: d.observaciones, creadoPorId: u.id,
    },
  });
  await registrarMovimiento(tx, {
    activoId: a.id, tipo: "ALTA", centroDestinoId: a.centroCostoId, ubicacionDestinoId: a.ubicacionId,
    responsableDestinoId: a.responsableId, usuarioId: u.id, detalle: `Alta por ${origen}`,
  });
  await auditar(tx, u, "CREAR", "Activo", a.id, `Alta del bien ${a.codigo} — ${a.descripcion}`, null, a);
  return a;
}
