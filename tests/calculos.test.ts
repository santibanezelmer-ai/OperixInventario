import { test } from "node:test";
import assert from "node:assert/strict";
import { inicioDepreciacion, mesesEntre, cuotaMensual, correccionMonetaria, costoPromedio, type Periodo } from "../src/lib/calculos";

const fecha = (s: string) => new Date(`${s}T00:00:00Z`);

test("inicio de depreciación según parámetro", () => {
  assert.deepEqual(inicioDepreciacion(fecha("2026-03-15"), "MES_SIGUIENTE"), { anio: 2026, mes: 4 });
  assert.deepEqual(inicioDepreciacion(fecha("2026-12-31"), "MES_SIGUIENTE"), { anio: 2027, mes: 1 });
  assert.deepEqual(inicioDepreciacion(fecha("2026-03-15"), "MES_ADQUISICION"), { anio: 2026, mes: 3 });
});

test("meses entre períodos", () => {
  assert.equal(mesesEntre({ anio: 2026, mes: 11 }, { anio: 2027, mes: 2 }), 3);
  assert.equal(mesesEntre({ anio: 2026, mes: 5 }, { anio: 2026, mes: 5 }), 0);
});

test("no deprecia antes del período de inicio", () => {
  const d = { valorActualizado: 1_200_000, valorResidual: 0, depreciacionAcumulada: 0, vidaUtilMeses: 12, fechaAdquisicion: fecha("2026-03-10") };
  assert.equal(cuotaMensual(d, { anio: 2026, mes: 3 }, "MES_SIGUIENTE"), 0);
  assert.equal(cuotaMensual(d, { anio: 2026, mes: 4 }, "MES_SIGUIENTE"), 100_000);
});

test("la depreciación total en la vida útil iguala el valor depreciable exacto (sin descuadre por redondeo)", () => {
  const d = { valorActualizado: 1_000_003, valorResidual: 1, depreciacionAcumulada: 0, vidaUtilMeses: 36, fechaAdquisicion: fecha("2025-12-20") };
  let p: Periodo = { anio: 2026, mes: 1 };
  for (let i = 0; i < 40; i++) {
    d.depreciacionAcumulada += cuotaMensual(d, p, "MES_SIGUIENTE");
    p = p.mes === 12 ? { anio: p.anio + 1, mes: 1 } : { anio: p.anio, mes: p.mes + 1 };
  }
  assert.equal(d.depreciacionAcumulada, 1_000_002);
});

test("no deprecia bajo el valor residual ni bienes totalmente depreciados", () => {
  const d = { valorActualizado: 500_000, valorResidual: 50_000, depreciacionAcumulada: 450_000, vidaUtilMeses: 60, fechaAdquisicion: fecha("2020-01-01") };
  assert.equal(cuotaMensual(d, { anio: 2026, mes: 6 }, "MES_SIGUIENTE"), 0);
});

test("una revalorización se absorbe en la vida útil remanente", () => {
  // 12 meses de vida, 6 depreciados (600.000) y luego CM eleva el valor a 1.260.000 con dep. ajustada a 630.000
  const d = { valorActualizado: 1_260_000, valorResidual: 0, depreciacionAcumulada: 630_000, vidaUtilMeses: 12, fechaAdquisicion: fecha("2025-12-05") };
  assert.equal(cuotaMensual(d, { anio: 2026, mes: 7 }, "MES_SIGUIENTE"), 105_000); // 630.000 / 6 meses restantes
});

test("corrección monetaria aplica el porcentaje al valor y a la depreciación acumulada", () => {
  assert.deepEqual(correccionMonetaria(1_000_000, 200_000, 3.9), { monto: 39_000, ajusteDep: 7_800 });
  assert.deepEqual(correccionMonetaria(1_000_000, 0, 0), { monto: 0, ajusteDep: 0 });
});

test("costo promedio ponderado", () => {
  assert.equal(costoPromedio(10, 100, 10, 200), 150);
  assert.equal(costoPromedio(0, 0, 5, 80), 80);
  assert.equal(costoPromedio(-0, 0, 0, 90), 90);
});
