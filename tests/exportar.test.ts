import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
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
