import { asegurarPeriodoAbierto } from "./periodos";
import { Prisma, type Tx } from "./db";
import { AppError } from "./errors";
import type { Activo } from "@prisma/client";
import { auditarLote } from "./audit";
import { formatoFolio, siguiente } from "./correlativos";
import { insertarLote, porLotes } from "./lotes";
import { parametro } from "./parametros";
import type { UsuarioSesion } from "./auth";

/** Reserva códigos internos consecutivos, saltando los ya registrados y los `reservados` por el mismo lote. */
export async function generarCodigosActivo(tx: Tx, cuantos: number, reservados: Set<string> = new Set()): Promise<string[]> {
  const prefijo = ((await parametro("activos.prefijo")) || "ACT").toUpperCase();
  const libres: string[] = [];
  for (let i = 0; i < 50 && libres.length < cuantos; i++) {
    const n = cuantos - libres.length;
    const ultimo = await siguiente(tx, `ACTIVO_${prefijo}`, n);
    const tramo = Array.from({ length: n }, (_, k) => formatoFolio(prefijo, ultimo - n + 1 + k));
    const usados = new Set((await tx.activo.findMany({ where: { codigo: { in: tramo } }, select: { codigo: true } })).map((a) => a.codigo));
    libres.push(...tramo.filter((c) => !usados.has(c) && !reservados.has(c)));
  }
  if (libres.length < cuantos) throw new AppError("No fue posible generar un código único", 500);
  return libres;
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

/** Alta de uno o más bienes, con su historial y auditoría. Las validaciones repetidas se consultan una sola vez. `alCrear` recibe los bienes por tramos. */
export async function crearActivos(tx: Tx, lista: (DatosActivo & { origen: string })[], u: UsuarioSesion, alCrear?: (as: Activo[]) => void) {
  const memo = new Map<string, Promise<unknown>>();
  const unaVez = <T>(k: string, f: () => Promise<T>) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k) as Promise<T>; };
  const filas: Prisma.ActivoCreateManyInput[] = [];
  const sinCodigo = lista.filter((d) => !d.codigo?.trim()).length;
  for (const d of lista) {
    // Cierre mensual: no se registran altas con fecha en un período cerrado.
    await unaVez(`p${d.fechaAdquisicion.toISOString().slice(0, 7)}`, () => asegurarPeriodoAbierto(tx, d.fechaAdquisicion));
    const { clasificacion, vidaUtilDefecto } = await unaVez(`c${d.clasificacionId}`, () => validarClasificacion(tx, d.clasificacionId));
    await unaVez(`a${d.centroCostoId}|${d.ubicacionId}|${d.responsableId}`, () => validarAsignacion(tx, d.centroCostoId, d.ubicacionId, d.responsableId));
    const vida = d.vidaUtilMeses ?? vidaUtilDefecto;
    if (!vida || vida <= 0) throw new AppError("Indique la vida útil en meses (la clasificación no define una por defecto)");
    if ((d.valorResidual ?? 0) > d.valorAdquisicion) throw new AppError("El valor residual no puede superar el valor de adquisición");
    if ((d.depreciacionAcumulada ?? 0) > d.valorAdquisicion - (d.valorResidual ?? 0))
      throw new AppError("La depreciación acumulada inicial excede el monto depreciable");
    filas.push({
      codigo: d.codigo?.trim().toUpperCase() ?? "", descripcion: d.descripcion, marca: d.marca, modelo: d.modelo, serie: d.serie,
      clasificacionId: d.clasificacionId, proveedorId: d.proveedorId, documentoId: d.documentoId, documentoLineaId: d.documentoLineaId,
      fechaAdquisicion: d.fechaAdquisicion, valorAdquisicion: d.valorAdquisicion,
      valorActualizado: d.valorAdquisicion, valorResidual: d.valorResidual ?? 0,
      depreciacionAcumulada: d.depreciacionAcumulada ?? 0, vidaUtilMeses: vida,
      depreciable: d.depreciable ?? clasificacion.depreciable, centroCostoId: d.centroCostoId, ubicacionId: d.ubicacionId,
      responsableId: d.responsableId, estadoConservacion: d.estadoConservacion ?? "BUENO", prestable: d.prestable ?? false,
      observaciones: d.observaciones, creadoPorId: u.id,
    });
  }
  if (sinCodigo) { const codigos = await generarCodigosActivo(tx, sinCodigo, new Set(filas.map((f) => f.codigo))); for (const f of filas) if (!f.codigo) f.codigo = codigos.shift()!; }
  const origen = new Map(filas.map((f, i) => [f.codigo, lista[i].origen]));
  await porLotes(filas, async (l) => {
    const ahora = new Date();
    const as = await insertarLote<Activo>(tx, "activos", l.map((f) => ({ ...f, updatedAt: ahora })));
    await insertarLote(tx, "movimientos_activo", as.map((a) => ({
      activoId: a.id, tipo: "ALTA", centroDestinoId: a.centroCostoId, ubicacionDestinoId: a.ubicacionId,
      responsableDestinoId: a.responsableId, usuarioId: u.id, detalle: `Alta por ${origen.get(a.codigo)}`,
    })));
    await auditarLote(tx, u, as.map((a) => ({ accion: "CREAR", entidad: "Activo", entidadId: a.id, descripcion: `Alta del bien ${a.codigo} — ${a.descripcion}`, despues: a })));
    alCrear?.(as);
  }, 250);
}

export async function crearActivo(tx: Tx, d: DatosActivo, u: UsuarioSesion, origen = "registro manual") {
  let creado!: Activo;
  await crearActivos(tx, [{ ...d, origen }], u, ([a]) => { creado = a; });
  return creado;
}
