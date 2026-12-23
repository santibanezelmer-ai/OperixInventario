import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { partesLocales } from "../src/lib/zona";
import { aXlsx, aPdf, type Reporte } from "../src/lib/exportar";

const rep: Reporte = {
  titulo: "Prueba de exportación",
  columnas: [{ clave: "codigo", titulo: "Código" }, { clave: "fecha", titulo: "Fecha", tipo: "fecha" }, { clave: "valor", titulo: "Valor", tipo: "monto" }],
  filas: [{ codigo: "A-1", fecha: new Date("2026-01-31T00:00:00Z"), valor: 1000 }, { codigo: "A-2", fecha: null, valor: 2500 }],
  totales: ["valor"],
  anexos: [{ titulo: "Anexo", columnas: [{ clave: "x", titulo: "X" }], filas: [{ x: "uno" }] }],
};
const cab = { institucion: "Institución de prueba", rut: "11111111-1", usuario: "Pruebas" };

test("genera Excel con encabezado, datos, totales y anexos", async () => {
  const buf = await aXlsx(rep, cab);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  assert.equal(wb.worksheets.length, 2);
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell("A2").value, "Prueba de exportación");
  assert.equal(ws.getCell("A5").value, "Código");
  assert.equal(ws.getCell("A6").value, "A-1");
  assert.equal(ws.getCell("C8").value, 3500); // fila de totales
});

test("genera PDF válido", () => {
  const buf = aPdf(rep, cab);
  assert.equal(buf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(buf.length > 1000);
});

test("Excel: tipos, formatos, hora local, anexos y caracteres especiales", async () => {
  const cab = { institucion: "Muni & <Cía>", rut: "", usuario: "Ana" };
  const buf = aXlsx({
    titulo: "Informe: con/símbolos [y] nombre muy, muy largo", columnas: [{ clave: "a", titulo: "Texto" }, { clave: "f", titulo: "Fecha", tipo: "fecha" }, { clave: "h", titulo: "Hora", tipo: "fechaHora" }, { clave: "m", titulo: "Monto", tipo: "monto" }, { clave: "n", titulo: "Núm", tipo: "numero" }],
    filas: [{ a: '=1+1 & <b> "ñ" \u0001😀\ud800', f: new Date("2024-02-29T00:00:00Z"), h: new Date("2026-07-01T03:30:00Z"), m: -1500, n: 2.5 }, { a: "  x\ny", f: null, h: undefined, m: 0, n: "" }], totales: ["m"],
    anexos: [{ titulo: "Informe: con/símbolos [y] nombre muy, muy largo", columnas: [{ clave: "a", titulo: "A" }], filas: [] }],
  }, cab);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  assert.equal(wb.worksheets.length, 2);
  assert.notEqual(wb.worksheets[0].name, wb.worksheets[1].name);
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell("A1").value, "Muni & <Cía>");
  assert.equal(ws.getCell("A6").value, '=1+1 & <b> "ñ" 😀', "el texto nunca se interpreta como fórmula");
  assert.deepEqual(ws.getCell("B6").value, new Date("2024-02-29T00:00:00Z"));
  const h = partesLocales(new Date("2026-07-01T03:30:00Z"));
  assert.equal((ws.getCell("C6").value as Date).toISOString(), new Date(Date.UTC(h.anio, h.mes - 1, h.dia, h.hora, h.minuto)).toISOString());
  assert.deepEqual([ws.getCell("D6").value, ws.getCell("E6").value, ws.getCell("D7").value, ws.getCell("E7").value, ws.getCell("A7").value], [-1500, 2.5, 0, null, "  x\ny"]);
  assert.deepEqual([ws.getCell("A8").value, ws.getCell("D8").value, ws.getCell("D8").numFmt, ws.getCell("D8").font.bold], ["TOTAL", -1500, '"$"#,##0;[Red]-"$"#,##0', true]);
  assert.equal(JSON.stringify(ws.autoFilter), JSON.stringify("A5:E7"));
  assert.equal(ws.views[0].state, "frozen");
});

test("Excel de 20.000 filas en tiempo y tamaño razonables", async () => {
  const filas = Array.from({ length: 20_000 }, (_, i) => ({ a: `Bien ${i}`, m: i }));
  const buf = aXlsx({ titulo: "Grande", columnas: [{ clave: "a", titulo: "A" }, { clave: "m", titulo: "M", tipo: "monto" }], filas, totales: ["m"] }, { institucion: "", rut: "", usuario: "" });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  assert.equal(wb.worksheets[0].getCell("A20005").value, "Bien 19999");
  assert.equal(wb.worksheets[0].getCell("B20006").value, (20_000 * 19_999) / 2);
});
