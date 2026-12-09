// Cálculos contables puros (sin acceso a datos) — cubiertos por pruebas unitarias.

export type ModoInicio = "MES_SIGUIENTE" | "MES_ADQUISICION";
export interface Periodo { anio: number; mes: number }

export const redondear = (n: number) => Math.round(n);
export const mesesEntre = (a: Periodo, b: Periodo) => (b.anio - a.anio) * 12 + (b.mes - a.mes);

/** Primer período en que el bien deprecia. `fecha` es una fecha DATE (UTC). */
export function inicioDepreciacion(fecha: Date, modo: ModoInicio): Periodo {
  let anio = fecha.getUTCFullYear();
  let mes = fecha.getUTCMonth() + 1;
  if (modo === "MES_SIGUIENTE") {
    mes += 1;
    if (mes > 12) { mes = 1; anio += 1; }
  }
  return { anio, mes };
}

export interface DatosDepreciacion {
  valorActualizado: number;
  valorResidual: number;
  depreciacionAcumulada: number;
  vidaUtilMeses: number;
  fechaAdquisicion: Date;
}

/**
 * Cuota de depreciación lineal mensual. Distribuye el saldo por depreciar
 * (valor actualizado − residual − depreciación acumulada) en los meses de vida útil
 * restantes, de modo que las revalorizaciones (corrección monetaria) se absorban
 * en la vida útil remanente y nunca se deprecie bajo el valor residual.
 */
export function cuotaMensual(d: DatosDepreciacion, periodo: Periodo, modo: ModoInicio): number {
  const inicio = inicioDepreciacion(d.fechaAdquisicion, modo);
  const k = mesesEntre(inicio, periodo); // 0 = primer mes de depreciación
  if (k < 0) return 0;
  const saldo = d.valorActualizado - d.valorResidual - d.depreciacionAcumulada;
  if (saldo <= 0) return 0;
  const restantes = d.vidaUtilMeses - k;
  if (restantes <= 1) return redondear(saldo);
  return Math.min(redondear(saldo / restantes), redondear(saldo));
}

/** Corrección monetaria: aplica el porcentaje de variación al valor y a la depreciación acumulada inicial. */
export function correccionMonetaria(valorActualizado: number, depAcumInicio: number, porcentaje: number) {
  const f = porcentaje / 100;
  return { monto: redondear(valorActualizado * f), ajusteDep: redondear(depAcumInicio * f) };
}

/** Costo promedio ponderado tras una entrada. */
export function costoPromedio(stockActual: number, costoActual: number, cantidadEntrada: number, costoEntrada: number): number {
  const total = stockActual + cantidadEntrada;
  if (total <= 0) return costoEntrada;
  return (stockActual * costoActual + cantidadEntrada * costoEntrada) / total;
}
