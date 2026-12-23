import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { recorrerHoja, type Valor } from "../src/lib/xlsx-lector";

const leer = (b: Uint8Array) => { const r: Record<number, Record<number, Valor>> = {}; recorrerHoja(b, (f, v) => { r[f] = Object.fromEntries(v); }); return r; };
async function libro(armar: (ws: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void) {
  const wb = new ExcelJS.Workbook(); armar(wb.addWorksheet("Uno"), wb); wb.addWorksheet("Dos").addRow(["otra hoja"]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

test("lee los mismos valores que escribe Excel", async () => {
  const f = new Date(Date.UTC(2024, 1, 29));
  const b = await libro((ws) => {
    ws.addRow(["código", "Ñandú & <Cía> \"x\"", "  con espacios  "]);
    ws.addRow([1234567.89, -5, 0, true, false, f]);
    ws.getCell("B4").value = { richText: [{ text: "ri" }, { font: { bold: true }, text: "co" }] };
    ws.getCell("C4").value = { formula: "1+1", result: 2 };
    ws.getCell("D4").value = { formula: "\"a\"&\"b\"", result: "ab" };
    ws.getCell("E4").value = { text: "enlace", hyperlink: "https://example.com" };
    ws.getCell("F4").value = { error: "#N/A" };
    ws.getCell("AB4").value = "lejos";
    ws.getCell("A6").value = 45351; ws.getCell("A6").numFmt = "dd/mm/yyyy";
    ws.getCell("B6").value = 1500; ws.getCell("B6").numFmt = '"$"#,##0;[Red]-"$"#,##0';
    ws.getCell("C6").value = "línea 1\nlínea 2";
    ws.getCell("D6").value = "   ";
  });
  assert.deepEqual(leer(b), {
    1: { 1: "código", 2: 'Ñandú & <Cía> "x"', 3: "con espacios" },
    2: { 1: 1234567.89, 2: -5, 3: 0, 4: true, 5: false, 6: f },
    4: { 2: "rico", 3: 2, 4: "ab", 5: "enlace", 28: "lejos" },
    6: { 1: f, 2: 1500, 3: "línea 1\nlínea 2" },
  });
});

test("acepta variantes de otros programas: prefijos, texto en línea, celdas sin referencia y fechas desde 1904", async () => {
  const partes = unzipSync(await libro((ws) => ws.addRow(["x"])));
  const con = (hoja: string, libroXml = (s: string) => s) => zipSync({ ...partes, "xl/worksheets/sheet1.xml": strToU8(hoja), "xl/workbook.xml": strToU8(libroXml(strFromU8(partes["xl/workbook.xml"]))) });
  assert.deepEqual(leer(con(`<x:worksheet xmlns:x="u"><x:sheetData><x:row><x:c t="inlineStr"><x:is><x:t xml:space="preserve">a&#241;o</x:t></x:is></x:c><x:c/><x:c><x:v>7</x:v></x:c></x:row></x:sheetData></x:worksheet>`)), { 1: { 1: "año", 3: 7 } });
  assert.deepEqual(leer(con(`<worksheet><sheetData><row r="3"><c r="B3" t="d"><v>2024-02-29</v></c></row></sheetData></worksheet>`)), { 3: { 2: new Date(Date.UTC(2024, 1, 29)) } });
});

test("se detiene cuando se le pide y rechaza lo que no es un libro", async () => {
  let n = 0;
  recorrerHoja(await libro((ws) => { for (let i = 0; i < 50; i++) ws.addRow([i]); }), () => ++n < 10);
  assert.equal(n, 10);
  assert.throws(() => leer(zipSync({ "a.txt": strToU8("x") })));
  assert.throws(() => leer(strToU8("PK no es zip")));
});
