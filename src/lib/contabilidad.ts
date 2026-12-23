import { prisma, Prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { auditar } from "./audit";
import { asegurarPeriodoAbierto } from "./periodos";
import { siguiente } from "./correlativos";
import { parametro } from "./parametros";
import { cuotaMensual, correccionMonetaria, type ModoInicio } from "./calculos";
import { periodoTexto, toNum } from "./format";
import { actualizarValores, insertarLote, porLotes } from "./lotes";
import type { UsuarioSesion } from "./auth";

const D = (n: number) => new Prisma.Decimal(n);
const finDeMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0));

export interface CuentasClasif { activo: number | null; depAcum: number | null; gastoDep: number | null }

/** Resuelve las cuentas contables de una clasificación heredándolas del ancestro más cercano. */
export async function resolverCuentas(db: Tx | typeof prisma) {
  const todas = await db.clasificacion.findMany({
    select: { id: true, padreId: true, cuentaActivoId: true, cuentaDepAcumId: true, cuentaGastoDepId: true },
  });
  const porId = new Map(todas.map((c) => [c.id, c]));
  const cache = new Map<number, CuentasClasif>();
  return (id: number): CuentasClasif => {
    if (cache.has(id)) return cache.get(id)!;
    const r: CuentasClasif = { activo: null, depAcum: null, gastoDep: null };
    let n = porId.get(id);
    while (n && (r.activo === null || r.depAcum === null || r.gastoDep === null)) {
      r.activo ??= n.cuentaActivoId;
      r.depAcum ??= n.cuentaDepAcumId;
      r.gastoDep ??= n.cuentaGastoDepId;
      n = n.padreId ? porId.get(n.padreId) : undefined;
    }
    cache.set(id, r);
    return r;
  };
}

async function cuentaPorParametro(db: Tx, clave: string, descripcion: string): Promise<number> {
  const codigo = (await parametro(clave)).trim();
  if (!codigo) throw new AppError(`Configure el parámetro "${clave}" (${descripcion}) en Administración › Parámetros`);
  const c = await db.cuentaContable.findUnique({ where: { codigo } });
  if (!c) throw new AppError(`La cuenta ${codigo} indicada en "${clave}" no existe en el plan de cuentas`);
  return c.id;
}

type LineaAsiento = { cuentaId: number; centroCostoId: number | null; debe: number; haber: number; glosa?: string };

/** Agrupa líneas por cuenta/centro/lado y crea el asiento (cuadrado). */
async function crearAsiento(
  tx: Tx,
  datos: { fecha: Date; tipo: "DEPRECIACION" | "CORRECCION_MONETARIA" | "BAJA" | "AJUSTE" | "ALTA"; glosa: string; procesoId?: number; activoId?: number; usuarioId: number },
  lineas: LineaAsiento[],
) {
  const agrupadas = new Map<string, LineaAsiento>();
  for (const l of lineas) {
    if (l.debe === 0 && l.haber === 0) continue;
    const k = `${l.cuentaId}|${l.centroCostoId}|${l.debe > 0 ? "D" : "H"}`;
    const a = agrupadas.get(k);
    if (a) { a.debe += l.debe; a.haber += l.haber; } else agrupadas.set(k, { ...l });
  }
  const finales = [...agrupadas.values()];
  const debe = finales.reduce((s, l) => s + l.debe, 0);
  const haber = finales.reduce((s, l) => s + l.haber, 0);
  if (Math.abs(debe - haber) > 0.005) throw new AppError(`Asiento descuadrado (debe ${debe} / haber ${haber})`, 500);
  if (finales.length === 0) return null;
  const numero = await siguiente(tx, "ASIENTO");
  return tx.asientoContable.create({
    data: {
      numero, fecha: datos.fecha, anio: datos.fecha.getUTCFullYear(), mes: datos.fecha.getUTCMonth() + 1,
      tipo: datos.tipo, glosa: datos.glosa, procesoId: datos.procesoId, activoId: datos.activoId,
      total: D(debe), creadoPorId: datos.usuarioId,
      lineas: { create: finales.map((l) => ({ cuentaId: l.cuentaId, centroCostoId: l.centroCostoId, debe: D(l.debe), haber: D(l.haber), glosa: l.glosa })) },
    },
  });
}

/** Graba el detalle por bien y traspasa los valores nuevos a cada uno. */
async function guardarDetalles(tx: Tx, detalles: Prisma.ProcesoDetalleCreateManyInput[]) {
  await porLotes(detalles, (l) => insertarLote(tx, "procesos_detalle", l));
  await actualizarValores(tx, detalles.map((d) => ({
    id: d.activoId, depreciacionAcumulada: d.depAcumNueva as Prisma.Decimal,
    valorActualizado: String(d.valorActNuevo) === String(d.valorActAnterior) ? null : (d.valorActNuevo as Prisma.Decimal),
  })));
}

// ---------------------------------------------------------------------------
// DEPRECIACIÓN MENSUAL
// ---------------------------------------------------------------------------

export async function procesarDepreciacion(anio: number, mes: number, u: UsuarioSesion) {
  const modo = ((await parametro("depreciacion.inicio")) || "MES_SIGUIENTE") as ModoInicio;
  return prisma.$transaction(async (tx) => {
    const fecha = finDeMes(anio, mes);
    await asegurarPeriodoAbierto(tx, fecha);
    const existente = await tx.procesoContable.findFirst({ where: { tipo: "DEPRECIACION", anio, mes, estado: "PROCESADO" } });
    if (existente) throw new AppError(`La depreciación de ${periodoTexto(anio, mes)} ya fue procesada`, 409);
    const ultimo = await tx.procesoContable.findFirst({
      where: { tipo: "DEPRECIACION", estado: "PROCESADO" }, orderBy: [{ anio: "desc" }, { mes: "desc" }],
    });
    if (ultimo) {
      const esperado = ultimo.mes === 12 ? { anio: ultimo.anio + 1, mes: 1 } : { anio: ultimo.anio, mes: ultimo.mes + 1 };
      if (esperado.anio !== anio || esperado.mes !== mes)
        throw new AppError(`Los procesos deben ser correlativos: corresponde procesar ${periodoTexto(esperado.anio, esperado.mes)}`, 409);
    }

    const activos = await tx.activo.findMany({
      where: { depreciable: true, situacion: { not: "DADO_DE_BAJA" }, fechaAdquisicion: { lte: fecha } },
      select: { id: true, codigo: true, clasificacionId: true, centroCostoId: true, valorActualizado: true, valorResidual: true, depreciacionAcumulada: true, vidaUtilMeses: true, fechaAdquisicion: true },
    });
    const cuentas = await resolverCuentas(tx);
    const calculos = activos
      .map((a) => ({
        a,
        cuota: cuotaMensual({
          valorActualizado: toNum(a.valorActualizado), valorResidual: toNum(a.valorResidual),
          depreciacionAcumulada: toNum(a.depreciacionAcumulada), vidaUtilMeses: a.vidaUtilMeses, fechaAdquisicion: a.fechaAdquisicion,
        }, { anio, mes }, modo),
      }))
      .filter((c) => c.cuota > 0);

    const sinCuenta = new Set<number>();
    for (const c of calculos) {
      const r = cuentas(c.a.clasificacionId);
      if (!r.gastoDep || !r.depAcum) sinCuenta.add(c.a.clasificacionId);
    }
    if (sinCuenta.size) {
      const cl = await tx.clasificacion.findMany({ where: { id: { in: [...sinCuenta] } }, select: { codigo: true, nombre: true } });
      throw new AppError(`Faltan cuentas de gasto o depreciación acumulada en: ${cl.map((c) => `${c.codigo} ${c.nombre}`).join(", ")}`);
    }

    const total = calculos.reduce((s, c) => s + c.cuota, 0);
    const proceso = await tx.procesoContable.create({
      data: { tipo: "DEPRECIACION", anio, mes, totalMonto: D(total), totalActivos: calculos.length, ejecutadoPorId: u.id },
    });
    const lineas: LineaAsiento[] = [];
    const detalles: Prisma.ProcesoDetalleCreateManyInput[] = [];
    for (const { a, cuota } of calculos) {
      const anterior = toNum(a.depreciacionAcumulada);
      const nueva = anterior + cuota;
      detalles.push({
        procesoId: proceso.id, activoId: a.id, valorBase: a.valorActualizado, monto: D(cuota),
        depAcumAnterior: D(anterior), depAcumNueva: D(nueva), valorActAnterior: a.valorActualizado, valorActNuevo: a.valorActualizado,
      });
      const r = cuentas(a.clasificacionId);
      lineas.push({ cuentaId: r.gastoDep!, centroCostoId: a.centroCostoId, debe: cuota, haber: 0, glosa: "Gasto por depreciación" });
      lineas.push({ cuentaId: r.depAcum!, centroCostoId: a.centroCostoId, debe: 0, haber: cuota, glosa: "Depreciación acumulada" });
    }
    await guardarDetalles(tx, detalles);
    await crearAsiento(tx, { fecha, tipo: "DEPRECIACION", glosa: `Depreciación ${periodoTexto(anio, mes)}`, procesoId: proceso.id, usuarioId: u.id }, lineas);
    await auditar(tx, u, "PROCESAR", "ProcesoContable", proceso.id, `Depreciación ${periodoTexto(anio, mes)}: ${calculos.length} bienes, total ${total}`);
    return proceso;
  }, { timeout: 300_000, maxWait: 20_000 });
}

// ---------------------------------------------------------------------------
// CORRECCIÓN MONETARIA ANUAL (factores SII administrables)
// ---------------------------------------------------------------------------

export async function procesarCorreccion(anio: number, u: UsuarioSesion) {
  return prisma.$transaction(async (tx) => {
    const fecha = finDeMes(anio, 12);
    await asegurarPeriodoAbierto(tx, fecha);
    if (await tx.procesoContable.findFirst({ where: { tipo: "CORRECCION_MONETARIA", anio, estado: "PROCESADO" } }))
      throw new AppError(`La corrección monetaria del ejercicio ${anio} ya fue procesada`, 409);

    const factores = await tx.factorCorreccion.findMany({ where: { anio } });
    const pct = new Map(factores.map((f) => [f.mesOrigen, toNum(f.porcentaje)]));
    const inicioEjercicio = new Date(Date.UTC(anio, 0, 1));
    const activos = await tx.activo.findMany({
      where: { situacion: { not: "DADO_DE_BAJA" }, fechaAdquisicion: { lte: fecha } },
      select: { id: true, clasificacionId: true, centroCostoId: true, valorActualizado: true, depreciacionAcumulada: true, fechaAdquisicion: true },
    });
    const faltan = new Set<number>();
    for (const a of activos) {
      const m = a.fechaAdquisicion < inicioEjercicio ? 0 : a.fechaAdquisicion.getUTCMonth() + 1;
      if (!pct.has(m)) faltan.add(m);
    }
    if (faltan.size)
      throw new AppError(`Faltan factores de corrección monetaria ${anio} para: ${[...faltan].sort((x, y) => x - y).map((m) => (m === 0 ? "saldo inicial" : `mes ${m}`)).join(", ")}. Ingréselos desde la publicación oficial del SII.`);

    const depAnio = await tx.procesoDetalle.groupBy({
      by: ["activoId"], _sum: { monto: true },
      where: { proceso: { tipo: "DEPRECIACION", anio, estado: "PROCESADO" } },
    });
    const depDelAnio = new Map(depAnio.map((d) => [d.activoId, toNum(d._sum.monto)]));
    const cuentas = await resolverCuentas(tx);
    const cuentaCM = await cuentaPorParametro(tx, "contabilidad.cuenta_correccion", "cuenta de corrección monetaria");

    const calc = activos.map((a) => {
      const m = a.fechaAdquisicion < inicioEjercicio ? 0 : a.fechaAdquisicion.getUTCMonth() + 1;
      const p = pct.get(m)!;
      const depInicio = m === 0 ? Math.max(0, toNum(a.depreciacionAcumulada) - (depDelAnio.get(a.id) ?? 0)) : 0;
      return { a, p, ...correccionMonetaria(toNum(a.valorActualizado), depInicio, p) };
    }).filter((c) => c.monto !== 0 || c.ajusteDep !== 0);

    const sinCuenta = new Set<number>();
    for (const c of calc) { const r = cuentas(c.a.clasificacionId); if (!r.activo || !r.depAcum) sinCuenta.add(c.a.clasificacionId); }
    if (sinCuenta.size) {
      const cl = await tx.clasificacion.findMany({ where: { id: { in: [...sinCuenta] } }, select: { codigo: true, nombre: true } });
      throw new AppError(`Faltan cuentas de activo o depreciación acumulada en: ${cl.map((c) => `${c.codigo} ${c.nombre}`).join(", ")}`);
    }
    const negativos = calc.some((c) => c.monto < 0);
    if (negativos) throw new AppError("Los porcentajes negativos no están soportados; revise los factores ingresados");

    const total = calc.reduce((s, c) => s + c.monto, 0);
    const proceso = await tx.procesoContable.create({
      data: { tipo: "CORRECCION_MONETARIA", anio, mes: 12, totalMonto: D(total), totalActivos: calc.length, ejecutadoPorId: u.id },
    });
    const lineas: LineaAsiento[] = [];
    const detalles: Prisma.ProcesoDetalleCreateManyInput[] = [];
    for (const c of calc) {
      const vAnt = toNum(c.a.valorActualizado);
      const dAnt = toNum(c.a.depreciacionAcumulada);
      detalles.push({
        procesoId: proceso.id, activoId: c.a.id, valorBase: D(vAnt), porcentaje: D(c.p), monto: D(c.monto), ajusteDepAcum: D(c.ajusteDep),
        depAcumAnterior: D(dAnt), depAcumNueva: D(dAnt + c.ajusteDep), valorActAnterior: D(vAnt), valorActNuevo: D(vAnt + c.monto),
      });
      const r = cuentas(c.a.clasificacionId);
      lineas.push({ cuentaId: r.activo!, centroCostoId: c.a.centroCostoId, debe: c.monto, haber: 0 });
      lineas.push({ cuentaId: cuentaCM, centroCostoId: c.a.centroCostoId, debe: 0, haber: c.monto });
      lineas.push({ cuentaId: cuentaCM, centroCostoId: c.a.centroCostoId, debe: c.ajusteDep, haber: 0 });
      lineas.push({ cuentaId: r.depAcum!, centroCostoId: c.a.centroCostoId, debe: 0, haber: c.ajusteDep });
    }
    await guardarDetalles(tx, detalles);
    await crearAsiento(tx, { fecha, tipo: "CORRECCION_MONETARIA", glosa: `Corrección monetaria ejercicio ${anio}`, procesoId: proceso.id, usuarioId: u.id }, lineas);
    await auditar(tx, u, "PROCESAR", "ProcesoContable", proceso.id, `Corrección monetaria ${anio}: ${calc.length} bienes, total ${total}`);
    return proceso;
  }, { timeout: 300_000, maxWait: 20_000 });
}

/** Anula el último proceso de su tipo, revirtiendo valores de los bienes. */
export async function anularProceso(id: number, u: UsuarioSesion) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.procesoContable.findUnique({ where: { id }, include: { detalles: true } });
    if (!p || p.estado !== "PROCESADO") throw new AppError("Proceso no encontrado o ya anulado", 404);
    await asegurarPeriodoAbierto(tx, finDeMes(p.anio, p.mes));
    const posterior = await tx.procesoContable.findFirst({
      where: { estado: "PROCESADO", id: { not: p.id }, OR: [{ anio: { gt: p.anio } }, { anio: p.anio, mes: { gt: p.mes } }] },
    });
    if (posterior) throw new AppError("Sólo puede anularse el último proceso contable vigente", 409);
    await actualizarValores(tx, p.detalles.map((d) => ({ id: d.activoId, depreciacionAcumulada: d.depAcumAnterior, valorActualizado: d.valorActAnterior })));
    await tx.procesoContable.update({ where: { id }, data: { estado: "ANULADO", anuladoPorId: u.id, fechaAnulacion: new Date() } });
    await tx.asientoContable.updateMany({ where: { procesoId: id }, data: { anulado: true } });
    await auditar(tx, u, "ANULAR", "ProcesoContable", id, `Anulación de ${p.tipo} ${periodoTexto(p.anio, p.mes)}`);
  }, { timeout: 300_000 });
}

/** Asiento de baja: elimina el activo y su depreciación acumulada; el valor libro va a pérdida. */
export async function asientoBaja(tx: Tx, activoId: number, fecha: Date, usuarioId: number) {
  const a = await tx.activo.findUniqueOrThrow({ where: { id: activoId } });
  const r = (await resolverCuentas(tx))(a.clasificacionId);
  const valor = toNum(a.valorActualizado);
  const dep = toNum(a.depreciacionAcumulada);
  const libro = valor - dep;
  if (valor === 0) return null;
  if (!r.activo || (dep > 0 && !r.depAcum))
    throw new AppError(`La clasificación del bien ${a.codigo} no tiene cuentas de activo/depreciación acumulada configuradas`);
  const lineas: LineaAsiento[] = [
    { cuentaId: r.activo, centroCostoId: a.centroCostoId, debe: 0, haber: valor, glosa: `Baja ${a.codigo}` },
  ];
  if (dep > 0) lineas.push({ cuentaId: r.depAcum!, centroCostoId: a.centroCostoId, debe: dep, haber: 0, glosa: `Baja ${a.codigo}` });
  if (libro > 0) {
    const perdida = await cuentaPorParametro(tx, "contabilidad.cuenta_perdida_baja", "cuenta de pérdida por baja");
    lineas.push({ cuentaId: perdida, centroCostoId: a.centroCostoId, debe: libro, haber: 0, glosa: `Valor libro ${a.codigo}` });
  }
  return crearAsiento(tx, { fecha, tipo: "BAJA", glosa: `Baja del bien ${a.codigo} — ${a.descripcion}`.slice(0, 500), activoId, usuarioId }, lineas);
}
