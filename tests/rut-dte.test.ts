import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarRut } from "../src/lib/rut";
import { leerDte } from "../src/lib/dte";

test("normaliza y valida RUT (módulo 11)", () => {
  assert.equal(normalizarRut("12.345.678-5"), "12345678-5");
  assert.equal(normalizarRut("11111111-1"), "11111111-1");
  assert.equal(normalizarRut("12.345.678-K"), null);
  assert.equal(normalizarRut("abc"), null);
});

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<EnvioDTE xmlns="http://www.sii.cl/SiiDte"><SetDTE><DTE><Documento ID="F123">
  <Encabezado>
    <IdDoc><TipoDTE>33</TipoDTE><Folio>123</Folio><FchEmis>2026-11-20</FchEmis></IdDoc>
    <Emisor><RUTEmisor>11.111.111-1</RUTEmisor><RznSoc>Proveedor de Prueba</RznSoc><GiroEmis>Comercio</GiroEmis></Emisor>
    <Receptor><RUTRecep>12345678-5</RUTRecep></Receptor>
    <Totales><MntNeto>200000</MntNeto><IVA>38000</IVA><MntTotal>238000</MntTotal></Totales>
  </Encabezado>
  <Detalle><NroLinDet>1</NroLinDet><CdgItem><TpoCodigo>INT</TpoCodigo><VlrCodigo>NB-01</VlrCodigo></CdgItem><NmbItem>Notebook</NmbItem><QtyItem>2</QtyItem><PrcItem>90000</PrcItem><MontoItem>180000</MontoItem></Detalle>
  <Detalle><NroLinDet>2</NroLinDet><NmbItem>Mouse</NmbItem><QtyItem>4</QtyItem><MontoItem>20000</MontoItem></Detalle>
  <Referencia><TpoDocRef>801</TpoDocRef><FolioRef>OC-55</FolioRef></Referencia>
</Documento></DTE></SetDTE></EnvioDTE>`;

test("lee factura electrónica (EnvioDTE)", () => {
  const [d] = leerDte(XML);
  assert.equal(d.tipo, "FACTURA");
  assert.equal(d.folio, "123");
  assert.equal(d.fecha, "2026-11-20");
  assert.equal(d.emisor.rut, "11111111-1");
  assert.equal(d.receptorRut, "12345678-5");
  assert.equal(d.montoTotal, 238000);
  assert.equal(d.ordenCompra, "OC-55");
  assert.equal(d.lineas.length, 2);
  assert.deepEqual([d.lineas[0].codigoItem, d.lineas[0].cantidad, d.lineas[0].precioUnitario], ["NB-01", 2, 90000]);
  assert.equal(d.lineas[1].precioUnitario, 5000); // sin PrcItem: monto / cantidad
});

test("rechaza XML con DOCTYPE/ENTITY (XXE) y XML sin documento", () => {
  assert.throws(() => leerDte(`<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><DTE>&e;</DTE>`), /DOCTYPE/);
  assert.throws(() => leerDte(`<raiz><otro/></raiz>`), /documento/i);
});
