/** Carga desde Excel de cientos de filas: se graba por lotes y debe quedar igual que fila por fila. Requisitos de sistema.test.ts. */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { crearPrisma } from "../../src/lib/db";

const BASE = (process.env.OPERIX_URL || "http://localhost:3000").replace(/\/$/, "");
const DB_URL = process.env.DATABASE_URL || "";
if (!/test/i.test(new URL(DB_URL.replace(/^postgresql:/, "http:")).pathname)) throw new Error("Sólo contra una base cuyo nombre contenga 'test'");
const db = crearPrisma(DB_URL);
after(() => db.$disconnect());
const X = `M${Date.now().toString(36)}`.toUpperCase();

test("carga masiva por lotes", async (t) => {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { origin: BASE, "content-type": "application/json" }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_INITIAL_PASSWORD }) });
  const cookie = r.headers.getSetCookie().find((c) => c.startsWith("operix_session="))!.split(";")[0];
  const enviar = async (tipo: string, filas: unknown[][], accion = "confirmar") => {
    const wb = new ExcelJS.Workbook(); wb.addWorksheet("Datos").addRows(filas);
    const fd = new FormData(); fd.set("accion", accion); fd.set("archivo", new File([new Uint8Array(await wb.xlsx.writeBuffer())], "masa.xlsx"));
    const x = await fetch(`${BASE}/api/carga-inicial/${tipo}`, { method: "POST", headers: { origin: BASE, cookie }, body: fd });
    return { status: x.status, json: await x.json() };
  };
  // Con cuentas contables: sistema.test.ts deprecia después estos mismos bienes.
  const cuenta = async (n: number, tipo: "ACTIVO" | "GASTO") => (await db.cuentaContable.create({ data: { codigo: `${X}-${n}`, nombre: `${X} ${n}`, tipo } })).id;
  const cuentas = { cuentaActivoId: await cuenta(1, "ACTIVO"), cuentaDepAcumId: await cuenta(2, "ACTIVO"), cuentaGastoDepId: await cuenta(3, "GASTO") };
  let padreId: number | null = null;
  for (let nivel = 1; nivel <= 4; nivel++) padreId = (await db.clasificacion.create({ data: { codigo: `${X}${".1".repeat(nivel - 1)}`, nombre: `N${nivel}`, nivel, padreId, vidaUtilMeses: 60, ...cuentas } })).id;
  const centro = await db.centroCosto.create({ data: { codigo: X, nombre: X } });
  const N = 620, base = 60_000_000 + Math.floor(Math.random() * 9_000_000);
  const rut = (k: number) => { let s = 0, m = 2; for (const c of String(base + k).split("").reverse()) { s += Number(c) * m; m = m === 7 ? 2 : m + 1; } const d = 11 - (s % 11); return `${base + k}-${d === 11 ? 0 : d === 10 ? "K" : d}`; };

  await t.test("620 bienes: códigos únicos, historial y auditoría de cada uno", async () => {
    // Un código ya usado a mano dentro del tramo que tocaría asignar.
    const cor = await db.correlativo.findFirst({ where: { clave: { startsWith: "ACTIVO_" } } });
    const pref = cor?.clave.slice(7) ?? "ACT", ocupado = `${pref}-${String((cor?.valor ?? 0) + 300).padStart(6, "0")}`;
    const fila = (i: number) => [i === 0 ? ocupado : null, `Bien ${i} ${X}`, `${X}.1.1.1`, new Date(Date.UTC(2020, i % 12, 1)), 1000 + i, X, rut(i % 300), `Proveedor ${i % 300}`, "FACTURA", `${X}-${i % 310}`];
    const res = await enviar("bienes", [["codigo", "descripcion", "clasificacion_codigo", "fecha_adquisicion", "valor_adquisicion", "centro_costo_codigo", "proveedor_rut", "proveedor_razon_social", "documento_tipo", "documento_numero"], ...Array.from({ length: N }, (_, i) => fila(i))]);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.creados, N);
    const as = await db.activo.findMany({ where: { centroCostoId: centro.id } });
    assert.equal(new Set(as.map((a) => a.codigo)).size, N);
    for (const a of as) { const i = Number(a.descripcion.split(" ")[1]); assert.equal(Number(a.valorAdquisicion), 1000 + i); assert.equal(a.fechaAdquisicion.getUTCMonth(), i % 12); assert.equal(a.vidaUtilMeses, 60); }
    const ids = as.map((a) => a.id);
    const movs = await db.movimientoActivo.findMany({ where: { activoId: { in: ids } } });
    assert.equal(movs.length, N);
    for (const m of movs) { const i = Number(as.find((a) => a.id === m.activoId)!.descripcion.split(" ")[1]); assert.equal(m.detalle, `Alta por carga inicial Excel (masa.xlsx, fila ${i + 2})`); }
    assert.equal(await db.auditoria.count({ where: { entidad: "Activo", accion: "CREAR", entidadId: { in: ids.map(String) } } }), N);
    const a0 = await db.activo.findUniqueOrThrow({ where: { id: ids[400] }, include: { proveedor: true, documento: true } });
    const { proveedor, documento, ...solo } = a0, k = Number(a0.descripcion.split(" ")[1]);
    assert.deepEqual([proveedor!.razonSocial, documento!.numero, documento!.proveedorId], [`Proveedor ${k % 300}`, `${X}-${k % 310}`, proveedor!.id]);
    const audit = await db.auditoria.findFirstOrThrow({ where: { entidad: "Activo", entidadId: String(a0.id) } });
    assert.deepEqual(audit.datosDespues, JSON.parse(JSON.stringify(solo)), "la auditoría guarda el bien completo");
    assert.ok(audit.usuarioId && audit.userAgent);
    assert.equal(await db.proveedor.count({ where: { rut: { in: Array.from({ length: 300 }, (_, i) => rut(i)) } } }), 300);
    assert.equal(new Set(as.map((a) => a.documentoId)).size, new Set(Array.from({ length: N }, (_, i) => `${i % 300}|${i % 310}`)).size);
  });

  await t.test("existencias: un producto en dos bodegas, stock, kardex y mínimos", async () => {
    const [b1, b2] = await Promise.all([1, 2].map((n) => db.bodega.create({ data: { codigo: `${X}B${n}`, nombre: `B${n}`, centroCostoId: centro.id } })));
    await db.familiaProducto.create({ data: { codigo: X, nombre: X } });
    const cab = ["bodega_codigo", "producto_codigo", "producto_nombre", "familia_codigo", "unidad", "stock_minimo", "cantidad", "costo_unitario", "codigo_barra_1"];
    const filas = Array.from({ length: 550 }, (_, i) => [b1.codigo, `${X}P${i}`, `Producto ${i}`, X, "UN", i === 7 ? 3 : null, i + 1, 100, `${X}${i}`]);
    filas.push([b2.codigo, `${X}P7`, "Producto 7", X, "UN", 9, 5, 200, null]);
    const res = await enviar("existencias", [cab, ...filas]);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.creados, 550);
    const p7 = await db.producto.findUniqueOrThrow({ where: { codigo: `${X}P7` }, include: { stocks: true, kardex: true, codigosBarra: true } });
    assert.equal(Number(p7.stockMinimo), 9);
    assert.deepEqual(p7.stocks.map((s) => [s.bodegaId, Number(s.cantidad), Number(s.costoPromedio)]).sort(), [[b1.id, 8, 100], [b2.id, 5, 200]].sort());
    assert.equal(p7.kardex.length, 2); assert.equal(p7.codigosBarra.length, 1);
    assert.equal(await db.kardex.count({ where: { bodegaId: b1.id } }), 550);
    const mov = await db.movimientoBodega.findFirstOrThrow({ where: { bodegaId: b1.id }, include: { detalles: true } });
    assert.equal(mov.detalles.length, 550); assert.equal(Number(mov.total), (550 * 551) / 2 * 100);
    // Segunda carga sobre productos existentes: suma stock y promedia el costo.
    assert.equal((await enviar("existencias", [cab, [b1.codigo, `${X}P0`, null, null, null, 4, 1, 300, null]])).status, 200);
    const p0 = await db.producto.findUniqueOrThrow({ where: { codigo: `${X}P0` }, include: { stocks: true } });
    assert.deepEqual([Number(p0.stockMinimo), Number(p0.stocks[0].cantidad), Number(p0.stocks[0].costoPromedio)], [4, 2, 200]);
  });
});
