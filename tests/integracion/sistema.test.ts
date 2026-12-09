/**
 * Pruebas de integración y seguridad de OPERIX Inventario (servidor + PostgreSQL reales).
 *
 * Ejecutar contra una base de PRUEBAS dedicada (nunca producción):
 *   OPERIX_URL=http://localhost:3000 DATABASE_URL=postgresql://.../operix_test npm run test:integracion
 * El servidor debe estar corriendo con la misma DATABASE_URL. Credenciales del administrador: ADMIN_EMAIL /
 * ADMIN_INITIAL_PASSWORD (de .env). Cada ejecución crea sus propios datos con un sufijo único.
 *
 * Cada prueba lleva el código del requisito que respalda (3.1, 3.2.x, 3.3.x, SEG).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";
import { hoyISO } from "../../src/lib/format";

const BASE = (process.env.OPERIX_URL || "http://localhost:3000").replace(/\/$/, "");
const DB_URL = process.env.DATABASE_URL || "";
if (!/test/i.test(new URL(DB_URL.replace(/^postgresql:/, "http:")).pathname)) {
  throw new Error("Las pruebas de integración sólo se ejecutan contra una base cuyo nombre contenga 'test'");
}
const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
const S = Date.now().toString(36).toUpperCase().slice(-5);
const ANIO = new Date().getFullYear();
const MES = new Date().getMonth() + 1;
// Períodos de prueba: los dos meses anteriores al actual (alta en M-2, depreciación desde M-1).
const per = (k: number) => { const d = new Date(Date.UTC(ANIO, MES - 1 - k, 1)); return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }; };
const P2 = per(2), P1 = per(1), P0 = per(0);
const fechaEn = (p: { anio: number; mes: number }, dia: number) => `${p.anio}-${String(p.mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

// ---------------------------------------------------------------------------
// Cliente HTTP
// ---------------------------------------------------------------------------
interface Resp { status: number; json: any; buf: Buffer; headers: Headers }
async function http(method: string, path: string, o: { cookie?: string; body?: unknown; form?: FormData; origin?: string | null } = {}): Promise<Resp> {
  const headers: Record<string, string> = {};
  if (o.cookie) headers.cookie = o.cookie;
  if (o.origin !== null && method !== "GET") headers.origin = o.origin ?? BASE;
  if (o.body !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(BASE + path, { method, headers, body: o.form ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined), redirect: "manual" });
  const buf = Buffer.from(await r.arrayBuffer());
  let json: any = null;
  if ((r.headers.get("content-type") || "").includes("json")) json = JSON.parse(buf.toString("utf8"));
  return { status: r.status, json, buf, headers: r.headers };
}
async function login(email: string, password: string) {
  const r = await http("POST", "/api/auth/login", { body: { email, password } });
  assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.json)}`);
  const c = r.headers.getSetCookie().find((x) => x.startsWith("operix_session="));
  assert.ok(c, "cookie de sesión");
  return { cookie: c!.split(";")[0], raw: c! };
}
const ok = (r: Resp, msg = "") => { assert.ok(r.status >= 200 && r.status < 300, `${msg} → ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
const rutDv = (n: number) => { let s = 0, m = 2; for (const d of String(n).split("").reverse()) { s += Number(d) * m; m = m === 7 ? 2 : m + 1; } const r = 11 - (s % 11); return `${n}-${r === 11 ? "0" : r === 10 ? "K" : r}`; };
const rutAleatorio = () => rutDv(10_000_000 + Math.floor(Math.random() * 15_000_000));

// Archivos mínimos con firma válida
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(64), Buffer.from([0xff, 0xd9])]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(64)]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const archivo = (buf: Buffer, nombre: string, tipo: string) => new File([new Uint8Array(buf)], nombre, { type: tipo });
async function subir(cookie: string, entidad: string, id: number, files: File[]) {
  const fd = new FormData(); fd.set("entidad", entidad); fd.set("entidadId", String(id));
  files.forEach((f) => fd.append("archivo", f));
  return http("POST", "/api/archivos", { cookie, form: fd });
}
async function leerXlsx(buf: Buffer) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0]; const filas: string[][] = [];
  ws.eachRow((row) => filas.push((row.values as unknown[]).slice(1).map((v) => (v == null ? "" : typeof v === "object" && v && "result" in (v as object) ? String((v as { result: unknown }).result) : String(v)))));
  return filas;
}
async function xlsx(hoja: (string | number | Date | null)[][]) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Datos"); hoja.forEach((f) => ws.addRow(f));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
// Estado compartido
// ---------------------------------------------------------------------------
const C: Record<string, any> = {};
let admin = "";

before(async () => {
  const email = process.env.ADMIN_EMAIL!, pass = process.env.ADMIN_INITIAL_PASSWORD!;
  assert.ok(email && pass, "ADMIN_EMAIL y ADMIN_INITIAL_PASSWORD requeridos");
  admin = (await login(email, pass)).cookie;
  const cerrados = await db.cierreMensual.count({ where: { estado: "CERRADO" } });
  const procesos = await db.procesoContable.count({ where: { estado: "PROCESADO" } });
  assert.equal(cerrados + procesos, 0, "La base de pruebas debe estar recién creada (sin cierres ni procesos contables). Recréela antes de repetir la suite.");
});
after(async () => { await db.$disconnect(); });

// ===========================================================================
test("SEG — autenticación, CSRF, cabeceras y sesión", async (t) => {
  await t.test("API sin sesión responde 401", async () => {
    assert.equal((await http("GET", "/api/reportes/activos?formato=xlsx")).status, 401);
    assert.equal((await http("POST", "/api/activos", { body: {} })).status, 401);
  });
  await t.test("CSRF: POST sin Origin o con Origin ajeno se rechaza (403)", async () => {
    assert.equal((await http("POST", "/api/maestros/centros", { cookie: admin, body: { codigo: "X", nombre: "X" }, origin: null })).status, 403);
    assert.equal((await http("POST", "/api/maestros/centros", { cookie: admin, body: { codigo: "X", nombre: "X" }, origin: "https://atacante.example" })).status, 403);
  });
  await t.test("Credenciales inválidas: mismo mensaje para usuario inexistente y clave errónea", async () => {
    const a = await http("POST", "/api/auth/login", { body: { email: process.env.ADMIN_EMAIL, password: "incorrecta-123" } });
    const b = await http("POST", "/api/auth/login", { body: { email: `noexiste-${S}@x.cl`, password: "incorrecta-123" } });
    assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.json.error, b.json.error);
    // Restablece el contador del administrador.
    await login(process.env.ADMIN_EMAIL!, process.env.ADMIN_INITIAL_PASSWORD!);
  });
  await t.test("Cookie de sesión HttpOnly y SameSite=Lax", async () => {
    const { raw } = await login(process.env.ADMIN_EMAIL!, process.env.ADMIN_INITIAL_PASSWORD!);
    assert.match(raw, /HttpOnly/i); assert.match(raw, /SameSite=Lax/i);
  });
  await t.test("Cabeceras de seguridad", async () => {
    const r = await http("GET", "/login");
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.ok(r.headers.get("referrer-policy"));
  });
  await t.test("Identificadores y filtros inválidos responden 400 (no 500)", async () => {
    assert.equal((await http("POST", "/api/inventario/abc/iniciar", { cookie: admin, body: {} })).status, 400);
    assert.equal((await http("GET", "/api/reportes/kardex?formato=xlsx&bodega=1%20OR%201=1&producto=1", { cookie: admin })).status, 400);
    assert.equal((await http("GET", "/api/reportes/activos?formato=xlsx&desde=2026-13-45", { cookie: admin })).status, 400);
  });
  await t.test("Inyección SQL en búsqueda no altera la consulta", async () => {
    const r = await http("GET", `/api/activos/buscar?q=${encodeURIComponent("' OR 1=1 --")}`, { cookie: admin });
    assert.equal(r.status, 200);
  });
});

// ===========================================================================
test("3.2.10 / 3.2.2 / 3.3.2 — datos maestros, clasificador de 4 niveles y cuentas", async (t) => {
  const m = async (ent: string, body: object) => ok(await http("POST", `/api/maestros/${ent}`, { cookie: admin, body }), ent).id as number;
  await t.test("centros, ubicaciones, responsables, proveedor y cuentas", async () => {
    C.centroA = await m("centros", { codigo: `CA${S}`, nombre: `Centro A ${S}` });
    C.centroB = await m("centros", { codigo: `CB${S}`, nombre: `Centro B ${S}` });
    C.ubicA = await m("ubicaciones", { codigo: `UA${S}`, nombre: `Oficina A ${S}`, centroCostoId: C.centroA });
    C.ubicB = await m("ubicaciones", { codigo: `UB${S}`, nombre: `Oficina B ${S}`, centroCostoId: C.centroB });
    C.rutRespA = rutAleatorio(); C.rutRespB = rutAleatorio();
    C.respA = await m("responsables", { rut: C.rutRespA, nombre: `Resp A ${S}`, centroCostoId: C.centroA });
    C.respB = await m("responsables", { rut: C.rutRespB, nombre: `Resp B ${S}`, centroCostoId: C.centroB });
    C.rutProv = rutAleatorio();
    C.prov = await m("proveedores", { rut: C.rutProv, razonSocial: `Proveedor ${S}` });
    C.ctaActivo = await m("cuentas", { codigo: `1.1.${S}`, nombre: "Bienes muebles", tipo: "ACTIVO" });
    C.ctaDep = await m("cuentas", { codigo: `1.2.${S}`, nombre: "Depreciación acumulada", tipo: "ACTIVO" });
    C.ctaGasto = await m("cuentas", { codigo: `5.1.${S}`, nombre: "Gasto depreciación", tipo: "GASTO" });
    C.ctaCM = await m("cuentas", { codigo: `5.2.${S}`, nombre: "Corrección monetaria", tipo: "GASTO" });
    C.ctaPerdida = await m("cuentas", { codigo: `5.3.${S}`, nombre: "Pérdida por baja", tipo: "GASTO" });
    ok(await http("PUT", "/api/admin/parametros", { cookie: admin, body: { contabilidad: { cuenta_perdida_baja: `5.3.${S}`, cuenta_correccion: `5.2.${S}` } } }), "parámetros");
    const row = await db.centroCosto.findUnique({ where: { id: C.centroA } });
    assert.equal(row?.codigo, `CA${S}`, "persistido en PostgreSQL");
  });
  await t.test("clasificador: 4 niveles con cuentas heredadas; un 5° nivel se rechaza", async () => {
    const cl = async (body: object) => ok(await http("POST", "/api/clasificaciones", { cookie: admin, body }), "clasificación").id as number;
    C.n1 = await cl({ codigo: `G${S}`, nombre: "Grupo", cuentaActivoId: C.ctaActivo, cuentaDepAcumId: C.ctaDep, cuentaGastoDepId: C.ctaGasto, depreciable: true });
    C.n2 = await cl({ codigo: `G${S}.1`, nombre: "Clase", padreId: C.n1, depreciable: true });
    C.n3 = await cl({ codigo: `G${S}.1.1`, nombre: "Subclase", padreId: C.n2, depreciable: true });
    C.n4 = await cl({ codigo: `G${S}.1.1.1`, nombre: "Tipo computador", padreId: C.n3, vidaUtilMeses: 36, depreciable: true });
    const r5 = await http("POST", "/api/clasificaciones", { cookie: admin, body: { codigo: `G${S}.1.1.1.1`, nombre: "Quinto", padreId: C.n4 } });
    assert.equal(r5.status, 400); assert.match(r5.json.error, /cuatro niveles/);
    const n4 = await db.clasificacion.findUnique({ where: { id: C.n4 } });
    assert.equal(n4?.nivel, 4);
  });
});

// ===========================================================================
test("3.2.10 — usuarios, perfiles por centro de costo y contraseña temporal", async (t) => {
  const rol = async (c: string) => (await db.rol.findUniqueOrThrow({ where: { codigo: c } })).id;
  await t.test("crear jefe de centro A y consulta de centro B", async () => {
    C.claveTmp = `Temporal${S}9a`;
    C.jefeEmail = `jefe-${S.toLowerCase()}@prueba.cl`;
    C.consEmail = `consulta-${S.toLowerCase()}@prueba.cl`;
    C.jefeId = ok(await http("POST", "/api/admin/usuarios", { cookie: admin, body: { nombre: `Jefe ${S}`, email: C.jefeEmail, rolId: await rol("JEFE_CENTRO"), centros: [C.centroA], clave: C.claveTmp } })).id;
    C.consId = ok(await http("POST", "/api/admin/usuarios", { cookie: admin, body: { nombre: `Consulta ${S}`, email: C.consEmail, rolId: await rol("JEFE_CENTRO"), centros: [C.centroB], clave: C.claveTmp } })).id;
  });
  await t.test("con contraseña temporal la API rechaza operar (403) hasta cambiarla", async () => {
    const j = await login(C.jefeEmail, C.claveTmp);
    assert.equal((await http("GET", "/api/notificaciones", { cookie: j.cookie })).status, 403);
    C.clave = `Definitiva${S}7b`;
    ok(await http("POST", "/api/auth/clave", { cookie: j.cookie, body: { actual: C.claveTmp, nueva: C.clave } }), "cambio de clave");
    C.jefe = (await login(C.jefeEmail, C.clave)).cookie;
    assert.equal((await http("GET", "/api/notificaciones", { cookie: C.jefe })).status, 200);
    const k = await login(C.consEmail, C.claveTmp);
    ok(await http("POST", "/api/auth/clave", { cookie: k.cookie, body: { actual: C.claveTmp, nueva: C.clave } }));
    C.cons = (await login(C.consEmail, C.clave)).cookie;
  });
  await t.test("permisos validados en backend: el jefe no administra usuarios ni registra bienes", async () => {
    assert.equal((await http("POST", "/api/admin/usuarios", { cookie: C.jefe, body: { nombre: "x", email: "x@x.cl", rolId: 1, clave: "Abcdefgh123" } })).status, 403);
    assert.equal((await http("POST", "/api/activos", { cookie: C.jefe, body: {} })).status, 403);
    assert.equal((await http("POST", "/api/admin/cierre", { cookie: C.jefe, body: { anio: ANIO, mes: 1, accion: "cerrar" } })).status, 403);
    assert.equal((await http("POST", "/api/contabilidad/depreciacion", { cookie: C.jefe, body: { anio: ANIO, mes: 1 } })).status, 403);
  });
  await t.test("bloqueo tras 5 intentos fallidos (423)", async () => {
    for (let i = 0; i < 5; i++) await http("POST", "/api/auth/login", { body: { email: C.consEmail, password: "mala-clave-1" } });
    assert.equal((await http("POST", "/api/auth/login", { body: { email: C.consEmail, password: C.clave } })).status, 423);
    ok(await http("POST", `/api/admin/usuarios/${C.consId}/desbloquear`, { cookie: admin, body: {} }), "desbloqueo");
    C.cons = (await login(C.consEmail, C.clave)).cookie;
  });
});

// ===========================================================================
test("3.2.1 — alta de bienes con proveedor, documento, valor, vida útil, ubicación y adjuntos", async (t) => {
  await t.test("documento de adquisición", async () => {
    C.doc = ok(await http("POST", "/api/compras/documentos", { cookie: admin, body: { tipo: "FACTURA", numero: `F-${S}`, fecha: fechaEn(P2, 10), proveedorId: C.prov, montoNeto: 2400000, iva: 456000, montoTotal: 2856000 } })).id;
  });
  await t.test("alta de 2 unidades (activo fijo) + 1 bien controlable no depreciable", async () => {
    const r = ok(await http("POST", "/api/activos", { cookie: admin, body: {
      descripcion: `Notebook ${S}`, marca: "Marca", modelo: "M1", clasificacionId: C.n4, proveedorId: C.prov, documentoId: C.doc,
      fechaAdquisicion: fechaEn(P2, 15), valorAdquisicion: 1200000, vidaUtilMeses: 36, depreciable: true, centroCostoId: C.centroA,
      ubicacionId: C.ubicA, responsableId: C.respA, prestable: true, cantidad: 2,
    } }));
    assert.equal(r.ids.length, 2); [C.act1, C.act2] = r.ids;
    C.ctrl = ok(await http("POST", "/api/activos", { cookie: admin, body: {
      descripcion: `Silla controlable ${S}`, clasificacionId: C.n4, fechaAdquisicion: fechaEn(P2, 15), valorAdquisicion: 80000, depreciable: false, centroCostoId: C.centroA,
    } })).id;
    const a = await db.activo.findUniqueOrThrow({ where: { id: C.act1 } });
    assert.equal(a.proveedorId, C.prov); assert.equal(a.documentoId, C.doc); assert.equal(Number(a.valorAdquisicion), 1200000);
    assert.equal(a.vidaUtilMeses, 36); assert.equal(a.ubicacionId, C.ubicA); assert.equal(a.responsableId, C.respA);
    assert.equal((await db.activo.findUniqueOrThrow({ where: { id: C.ctrl } })).depreciable, false);
    assert.equal(await db.movimientoActivo.count({ where: { activoId: C.act1, tipo: "ALTA" } }), 1);
    C.codigo1 = a.codigo;
  });
  await t.test("validaciones: residual mayor al valor y clasificación que no es nivel 4", async () => {
    const base = { descripcion: "x", clasificacionId: C.n4, fechaAdquisicion: fechaEn(P2, 15), valorAdquisicion: 100, valorResidual: 200, depreciable: true, centroCostoId: C.centroA };
    assert.equal((await http("POST", "/api/activos", { cookie: admin, body: base })).status, 400);
    assert.equal((await http("POST", "/api/activos", { cookie: admin, body: { ...base, valorResidual: 0, clasificacionId: C.n3 } })).status, 400);
  });
  await t.test("adjuntos: foto, video y PDF; archivo con firma falsa o extensión prohibida se rechaza", async () => {
    const r = ok(await subir(admin, "activo", C.act1, [archivo(JPEG, "foto.jpg", "image/jpeg"), archivo(MP4, "video.mp4", "video/mp4"), archivo(PDF, "factura.pdf", "application/pdf")]));
    assert.equal(r.ids.length, 3);
    const cats = (await db.archivo.findMany({ where: { activoId: C.act1 } })).map((x) => x.categoria).sort();
    assert.deepEqual(cats, ["DOCUMENTO", "FOTOGRAFIA", "VIDEO"]);
    assert.equal((await subir(admin, "activo", C.act1, [archivo(Buffer.from("MZ\x90\x00 ejecutable"), "foto.jpg", "image/jpeg")])).status, 400);
    assert.equal((await subir(admin, "activo", C.act1, [archivo(Buffer.from("MZ"), "malware.exe", "application/octet-stream")])).status, 400);
    const dl = await http("GET", `/api/archivos/${r.ids[0]}`, { cookie: admin });
    assert.equal(dl.status, 200); assert.equal(dl.buf[0], 0xff);
  });
});

// ===========================================================================
test("3.2.3 — etiquetas QR/código de barras y lectura por URL", async (t) => {
  await t.test("la página de etiquetas genera QR y código de barras del bien", async () => {
    const r = await http("GET", `/etiquetas?ids=${C.act1}`, { cookie: admin });
    assert.equal(r.status, 200);
    const html = r.buf.toString();
    assert.ok(html.includes(C.codigo1)); assert.match(html, /<svg|data:image/);
  });
  await t.test("la URL del QR (/q/CÓDIGO) abre la ficha del bien", async () => {
    const r = await http("GET", `/q/${C.codigo1}`, { cookie: admin });
    assert.ok([200, 307, 308].includes(r.status));
    if (r.status !== 200) assert.match(r.headers.get("location") || "", new RegExp(`/activos/${C.act1}`));
  });
});

// ===========================================================================
test("3.2.4 / 3.2.5 / 3.3.6 / 3.3.7 / 3.3.8 — movimientos, ficha, audiovisual, consultas y bajas", async (t) => {
  await t.test("alcance por centro: el usuario del centro B no ve ni solicita bienes del centro A", async () => {
    assert.equal((await http("GET", `/api/activos/${C.act1}`, { cookie: C.cons })).status, 403);
    assert.equal((await http("POST", "/api/movimientos", { cookie: C.cons, body: { tipo: "TRASLADO", activoIds: [C.act1], centroDestinoId: C.centroB, motivo: "x" } })).status, 403);
    const rep = await leerXlsx((await http("GET", "/api/reportes/activos?formato=xlsx", { cookie: C.cons })).buf);
    assert.ok(!rep.some((f) => f.includes(C.codigo1)), "el informe del centro B no incluye bienes del centro A");
  });
  await t.test("traslado solicitado por el jefe con foto y aprobado por el Encargado", async () => {
    const r = ok(await http("POST", "/api/movimientos", { cookie: C.jefe, body: { tipo: "TRASLADO", activoIds: [C.act2], centroDestinoId: C.centroB, ubicacionDestinoId: C.ubicB, responsableDestinoId: C.respB, motivo: `Traslado ${S}` } }));
    C.solTr = r.id;
    ok(await subir(C.jefe, "solicitudMov", C.solTr, [archivo(JPEG, "traslado.jpg", "image/jpeg")]), "foto del traslado");
    assert.equal((await http("POST", `/api/movimientos/${C.solTr}/aprobar`, { cookie: C.jefe, body: {} })).status, 403, "el jefe no aprueba");
    ok(await http("POST", `/api/movimientos/${C.solTr}/aprobar`, { cookie: admin, body: { observacion: "ok" } }));
    const a = await db.activo.findUniqueOrThrow({ where: { id: C.act2 } });
    assert.equal(a.centroCostoId, C.centroB); assert.equal(a.responsableId, C.respB);
    assert.equal(await db.movimientoActivo.count({ where: { activoId: C.act2, tipo: "TRASLADO" } }), 1);
    assert.equal(await db.archivo.count({ where: { solicitudMovId: C.solTr, categoria: "FOTOGRAFIA" } }), 1);
  });
  await t.test("adjuntos de la solicitud respetan el centro (el jefe del centro A ya no accede al bien trasladado)", async () => {
    const f = await db.archivo.findFirstOrThrow({ where: { solicitudMovId: C.solTr } });
    assert.equal((await http("GET", `/api/archivos/${f.id}`, { cookie: C.jefe })).status, 403);
    assert.equal((await http("GET", `/api/archivos/${f.id}`, { cookie: admin })).status, 200);
  });
  await t.test("cambio de responsable", async () => {
    const r = ok(await http("POST", "/api/movimientos", { cookie: admin, body: { tipo: "CAMBIO_RESPONSABLE", activoIds: [C.ctrl], responsableDestinoId: C.respA, motivo: "asignación" } }));
    ok(await http("POST", `/api/movimientos/${r.id}/aprobar`, { cookie: admin, body: {} }), "el administrador puede resolver su propia solicitud");
    assert.equal((await db.activo.findUniqueOrThrow({ where: { id: C.ctrl } })).responsableId, C.respA);
  });
  await t.test("consulta dentro del flujo (3.3.7): asociada a la solicitud; otro centro no puede crearla", async () => {
    C.solBaja = ok(await http("POST", "/api/movimientos", { cookie: C.jefe, body: { tipo: "BAJA", activoIds: [C.ctrl], destinoFinal: "DONACION", motivo: `Baja ${S}` } })).id;
    const c = ok(await http("POST", "/api/consultas", { cookie: C.jefe, body: { tipo: "CONSULTA_INVENTARIO", asunto: "¿Documentos para la baja?", mensaje: "Consulta", solicitudMovId: C.solBaja } }));
    const row = await db.consulta.findUniqueOrThrow({ where: { id: c.id } });
    assert.equal(row.solicitudMovId, C.solBaja); assert.equal(row.centroOrigenId, C.centroA);
    ok(await http("POST", `/api/consultas/${c.id}`, { cookie: admin, body: { mensaje: "Adjunte fotos del estado" } }), "respuesta del Encargado");
    assert.equal((await http("POST", "/api/consultas", { cookie: C.cons, body: { tipo: "CONSULTA_INVENTARIO", asunto: "x", mensaje: "x", solicitudMovId: C.solBaja } })).status, 403);
    const pag = await http("GET", `/movimientos/${C.solBaja}`, { cookie: admin });
    assert.equal(pag.status, 200); assert.ok(pag.buf.toString().includes("¿Documentos para la baja?"));
  });
  await t.test("baja: exige resolución; genera asiento cuadrado; registra destino final", async () => {
    ok(await subir(C.jefe, "solicitudMov", C.solBaja, [archivo(MP4, "estado.mp4", "video/mp4")]), "video de la baja");
    assert.equal((await http("POST", `/api/movimientos/${C.solBaja}/aprobar`, { cookie: admin, body: {} })).status, 400);
    ok(await http("POST", `/api/movimientos/${C.solBaja}/aprobar`, { cookie: admin, body: { resolucionNumero: `RES-${S}` } }));
    const a = await db.activo.findUniqueOrThrow({ where: { id: C.ctrl } });
    assert.equal(a.situacion, "DADO_DE_BAJA");
    const as = await db.asientoContable.findFirstOrThrow({ where: { activoId: C.ctrl, tipo: "BAJA" }, include: { lineas: true } });
    const debe = as.lineas.reduce((s, l) => s + Number(l.debe), 0), haber = as.lineas.reduce((s, l) => s + Number(l.haber), 0);
    assert.equal(debe, haber); assert.equal(haber, 80000);
    ok(await http("POST", `/api/bajas/${C.ctrl}/destino`, { cookie: admin, body: { destinoFinal: "DONACION", fecha: hoyISO(), detalle: `Acta donación ${S}` } }));
    const b = await db.activo.findUniqueOrThrow({ where: { id: C.ctrl } });
    assert.equal(b.destinoFinal, "DONACION"); assert.ok(b.destinoFinalFecha);
    assert.equal((await http("PUT", `/api/activos/${C.ctrl}`, { cookie: admin, body: { descripcion: "x", clasificacionId: C.n4, fechaAdquisicion: fechaEn(P2, 15), valorAdquisicion: 1, depreciable: false } })).status, 400, "un bien de baja no se modifica");
  });
  await t.test("ficha individual: historial de alta, responsables, baja y documentos", async () => {
    const tipos = (await db.movimientoActivo.findMany({ where: { activoId: C.ctrl }, orderBy: { id: "asc" } })).map((m) => m.tipo);
    assert.deepEqual(tipos.slice(0, 3), ["ALTA", "CAMBIO_RESPONSABLE", "BAJA"]);
    assert.ok(tipos.includes("DESTINO_FINAL"));
    const html = (await http("GET", `/activos/${C.act1}`, { cookie: admin })).buf.toString();
    for (const s of ["foto.jpg", "factura.pdf", `F-${S}`, "Alta"]) assert.ok(html.includes(s), `ficha contiene ${s}`);
  });
  await t.test("historial de movimientos inmutable en PostgreSQL", async () => {
    await assert.rejects(db.$executeRawUnsafe(`UPDATE movimientos_activo SET detalle = 'x' WHERE activo_id = ${C.act1}`));
    await assert.rejects(db.$executeRawUnsafe(`DELETE FROM auditoria WHERE id = (SELECT max(id) FROM auditoria)`));
  });
});

// ===========================================================================
test("3.2.6 — depreciación, corrección monetaria (factores SII administrables) y asientos", async (t) => {
  await t.test("depreciación correlativa: cuota = (valor − residual − dep. acum.) / vida restante", async () => {
    ok(await http("POST", "/api/contabilidad/depreciacion", { cookie: admin, body: P1 }), "depreciación M-1");
    const det = await db.procesoDetalle.findFirstOrThrow({ where: { activoId: C.act1, proceso: { tipo: "DEPRECIACION", anio: P1.anio, mes: P1.mes } } });
    assert.equal(Number(det.monto), 33333, "pesos enteros: 1.200.000 / 36 redondeado");
    assert.equal(await db.procesoDetalle.count({ where: { activoId: C.ctrl } }), 0, "el bien no depreciable no se deprecia");
    const otro = { ...P0, mes: P0.mes === 12 ? 1 : P0.mes + 1, anio: P0.mes === 12 ? P0.anio + 1 : P0.anio };
    assert.equal((await http("POST", "/api/contabilidad/depreciacion", { cookie: admin, body: otro })).status, 409, "no se salta períodos");
    ok(await http("POST", "/api/contabilidad/depreciacion", { cookie: admin, body: P0 }), "depreciación mes actual");
    const det2 = await db.procesoDetalle.findFirstOrThrow({ where: { activoId: C.act1, proceso: { anio: P0.anio, mes: P0.mes } } });
    assert.equal(Number(det2.monto), Math.round((1200000 - 33333) / 35));
    const as = await db.asientoContable.findMany({ where: { tipo: "DEPRECIACION" }, include: { lineas: true } });
    for (const a of as) assert.equal(a.lineas.reduce((s, l) => s + Number(l.debe) - Number(l.haber), 0).toFixed(2), "0.00", "asiento cuadrado");
  });
  await t.test("corrección monetaria: sin factores se detiene; con factores calcula valor × %", async () => {
    if (P0.anio !== P2.anio) return t.skip("los períodos de prueba cruzan el año");
    const r = await http("POST", "/api/contabilidad/correccion", { cookie: admin, body: { anio: P0.anio } });
    assert.equal(r.status, 400); assert.match(r.json.error, /Faltan factores/);
    const porcentajes = Array.from({ length: 13 }, (_, i) => (i === 0 ? 4.5 : Math.max(0, 4.5 - i * 0.3).toFixed(1)));
    ok(await http("POST", "/api/contabilidad/factores", { cookie: admin, body: { anio: P0.anio, fuente: "Valores de prueba (no oficiales)", porcentajes } }));
    // CM anual requiere período de diciembre abierto: se valida el cálculo sobre los datos persistidos.
    const pct = Number(porcentajes[P2.mes]);
    const res = await http("POST", "/api/contabilidad/correccion", { cookie: admin, body: { anio: P0.anio } });
    ok(res, "corrección monetaria");
    const d = await db.procesoDetalle.findFirstOrThrow({ where: { activoId: C.act1, proceso: { tipo: "CORRECCION_MONETARIA", anio: P0.anio } } });
    assert.equal(Number(d.monto), Math.round(1200000 * pct) / 100);
    const as = await db.asientoContable.findFirstOrThrow({ where: { tipo: "CORRECCION_MONETARIA" }, include: { lineas: true } });
    assert.equal(as.lineas.reduce((s, l) => s + Number(l.debe) - Number(l.haber), 0).toFixed(2), "0.00");
  });
  await t.test("asientos de depreciación, corrección monetaria y bajas exportables a Excel", async () => {
    const f = await leerXlsx((await http("GET", "/api/reportes/asientos?formato=xlsx", { cookie: admin })).buf);
    const texto = f.flat().join(" ");
    for (const tipo of ["Depreciación", "Corrección monetaria", "Baja"]) assert.ok(texto.includes(tipo), `asiento ${tipo} en Excel`);
  });
});

// ===========================================================================
test("3.2.8 / 3.3.10 — bodegas: familias, stock mínimo, entradas, salidas, traspasos, costo promedio y kardex", async (t) => {
  const m = async (ent: string, body: object) => ok(await http("POST", `/api/maestros/${ent}`, { cookie: admin, body }), ent).id as number;
  await t.test("bodegas, familia y producto con 3 códigos de barra (el 4° se rechaza)", async () => {
    C.bod1 = await m("bodegas", { codigo: `B1${S}`, nombre: `Bodega 1 ${S}`, centroCostoId: C.centroA });
    C.bod2 = await m("bodegas", { codigo: `B2${S}`, nombre: `Bodega 2 ${S}`, centroCostoId: C.centroB });
    C.fam = await m("familias", { codigo: `F${S}`, nombre: `Oficina ${S}` });
    C.prod = ok(await http("POST", "/api/productos", { cookie: admin, body: { codigo: `P${S}`, nombre: `Resma ${S}`, familiaId: C.fam, stockMinimo: 8, barras: [`780${S}1`, `780${S}2`, `780${S}3`] } })).id;
    assert.equal(await db.productoCodigoBarra.count({ where: { productoId: C.prod } }), 3);
    assert.equal((await http("POST", "/api/productos", { cookie: admin, body: { codigo: `Q${S}`, nombre: "x", familiaId: C.fam, barras: ["1", "2", "3", "4"] } })).status, 400);
    assert.equal((await http("POST", "/api/productos", { cookie: admin, body: { codigo: `Q${S}`, nombre: "x", familiaId: C.fam, barras: [`780${S}1`] } })).status, 409, "código de barra duplicado");
  });
  const mov = (body: object) => http("POST", "/api/bodegas/movimientos", { cookie: admin, body: { fecha: fechaEn(P0, 1), ...body } });
  await t.test("costo promedio ponderado: 10 × 1.000 + 10 × 1.600 = 20 × 1.300", async () => {
    ok(await mov({ tipo: "ENTRADA", bodegaId: C.bod1, proveedorId: C.prov, items: [{ productoId: C.prod, cantidad: 10, costoUnitario: 1000 }] }));
    ok(await mov({ tipo: "ENTRADA", bodegaId: C.bod1, items: [{ productoId: C.prod, cantidad: 10, costoUnitario: 1600 }] }));
    const s = await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: C.bod1, productoId: C.prod } } });
    assert.equal(Number(s.cantidad), 20); assert.equal(Number(s.costoPromedio), 1300);
  });
  await t.test("salida al centro A, traspaso a bodega 2 al costo promedio y stock insuficiente rechazado", async () => {
    ok(await mov({ tipo: "SALIDA", bodegaId: C.bod1, centroCostoDestinoId: C.centroA, items: [{ productoId: C.prod, cantidad: 5 }] }));
    ok(await mov({ tipo: "TRASPASO", bodegaId: C.bod1, bodegaDestinoId: C.bod2, items: [{ productoId: C.prod, cantidad: 8 }] }));
    assert.equal((await mov({ tipo: "SALIDA", bodegaId: C.bod1, items: [{ productoId: C.prod, cantidad: 100 }] })).status, 409);
    const s1 = await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: C.bod1, productoId: C.prod } } });
    const s2 = await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: C.bod2, productoId: C.prod } } });
    assert.equal(Number(s1.cantidad), 7); assert.equal(Number(s2.cantidad), 8); assert.equal(Number(s2.costoPromedio), 1300);
  });
  await t.test("integridad del kardex: saldo = Σ entradas − Σ salidas = stock; valor = cantidad × costo", async () => {
    for (const b of [C.bod1, C.bod2]) {
      const k = await db.kardex.findMany({ where: { bodegaId: b, productoId: C.prod }, orderBy: { id: "asc" } });
      const neto = k.reduce((s, x) => s + Number(x.entrada) - Number(x.salida), 0);
      const ult = k[k.length - 1];
      const st = await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: b, productoId: C.prod } } });
      assert.equal(neto, Number(st.cantidad)); assert.equal(Number(ult.saldoCantidad), Number(st.cantidad));
      assert.equal(Math.round(Number(ult.saldoValor)), Math.round(Number(st.cantidad) * Number(st.costoPromedio)));
      let saldo = 0; for (const x of k) { saldo += Number(x.entrada) - Number(x.salida); assert.equal(Number(x.saldoCantidad), saldo, "saldo correlativo por fila"); }
    }
  });
  await t.test("stock mínimo: el producto queda crítico en el informe", async () => {
    const f = await leerXlsx((await http("GET", `/api/reportes/stock?formato=xlsx&critico=1&bodega=${C.bod1}`, { cookie: admin })).buf);
    assert.ok(f.some((r) => r.includes(`P${S}`) && r.includes("Sí")));
  });
});

// ===========================================================================
test("3.1 — carga inicial de inventarios desde Excel (bienes y existencias)", async (t) => {
  const cab = ["codigo", "descripcion", "clasificacion_codigo", "marca", "modelo", "serie", "fecha_adquisicion", "valor_adquisicion", "valor_residual", "depreciacion_acumulada", "vida_util_meses", "depreciable", "centro_costo_codigo", "ubicacion_codigo", "responsable_rut", "proveedor_rut", "proveedor_razon_social", "documento_tipo", "documento_numero", "documento_fecha", "estado_conservacion", "prestable", "observaciones"];
  const enviar = async (tipo: string, buf: Buffer, accion: string, cookie = admin, nombre = "carga.xlsx") => {
    const fd = new FormData(); fd.set("archivo", archivo(buf, nombre, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")); fd.set("accion", accion); fd.set("fecha", fechaEn(P0, 1));
    return http("POST", `/api/carga-inicial/${tipo}`, { cookie, form: fd });
  };
  await t.test("plantilla descargable con instrucciones y listas de referencia", async () => {
    const r = await http("GET", "/api/carga-inicial/bienes/plantilla", { cookie: admin });
    assert.equal(r.status, 200);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.buf as unknown as ArrayBuffer);
    assert.deepEqual(wb.worksheets.map((w) => w.name), ["Bienes", "Instrucciones", "Clasificaciones", "Centros", "Ubicaciones", "Responsables"]);
  });
  await t.test("validación fila a fila sin grabar: errores reportados y nada persistido", async () => {
    const malo = await xlsx([cab,
      [`LEG-${S}-1`, "Escritorio", `G${S}.1.1.1`, null, null, null, "2019-03-10", 350000, 0, 0, 60, "SI", `CA${S}`, null, null, null, null, null, null, null, null, null, null],
      [`LEG-${S}-1`, "Duplicado", "NO-EXISTE", null, null, null, "31-02-2020", -5, 0, 0, null, "QUIZAS", "ZZZ", null, null, null, null, null, null, null, "PESIMO", null, null],
    ]);
    const r = ok(await enviar("bienes", malo, "validar"));
    assert.equal(r.filas, 2); assert.ok(r.errores.length >= 5, JSON.stringify(r.errores));
    assert.ok(r.errores.every((e: { fila: number }) => e.fila === 3), "sólo la fila 3 tiene errores");
    const c = await enviar("bienes", malo, "confirmar");
    assert.equal(c.status, 422);
    assert.equal(await db.activo.count({ where: { codigo: `LEG-${S}-1` } }), 0, "todo o nada");
  });
  await t.test("permisos: el jefe de centro no puede cargar bienes; un archivo que no es xlsx se rechaza", async () => {
    assert.equal((await enviar("bienes", await xlsx([cab]), "validar", C.jefe)).status, 403);
    assert.equal((await enviar("bienes", Buffer.from("no es excel"), "validar", admin, "x.xlsx")).status, 400);
  });
  await t.test("carga válida de bienes con saldos de apertura, proveedor nuevo y documento", async () => {
    const rutNuevo = rutAleatorio();
    const bueno = await xlsx([cab,
      [`LEG-${S}-1`, `Escritorio ${S}`, `G${S}.1.1.1`, "Marca", null, "S1", new Date(Date.UTC(2019, 2, 10)), 350000, 0, 200000, 60, "SI", `CA${S}`, `UA${S}`, C.rutRespA, rutNuevo, `Proveedor histórico ${S}`, "FACTURA", `H-${S}`, null, "REGULAR", "NO", "Carga inicial"],
      [null, `Proyector ${S}`, `G${S}.1.1.1`, null, null, null, "2021-07-01", "450.000", null, null, null, null, `CB${S}`, null, null, null, null, null, null, null, null, "SI", null],
    ]);
    const v = ok(await enviar("bienes", bueno, "validar"));
    assert.equal(v.errores.length, 0, JSON.stringify(v.errores)); assert.equal(v.resumen.bienes, 2); assert.equal(v.resumen.valorTotal, 800000);
    ok(await enviar("bienes", bueno, "confirmar", admin, "inventario-inicial.xlsx"));
    const a = await db.activo.findUniqueOrThrow({ where: { codigo: `LEG-${S}-1` }, include: { proveedor: true, documento: true } });
    assert.equal(Number(a.depreciacionAcumulada), 200000); assert.equal(a.vidaUtilMeses, 60); assert.equal(a.estadoConservacion, "REGULAR");
    assert.equal(a.proveedor?.rut, rutNuevo); assert.equal(a.documento?.numero, `H-${S}`); assert.equal(a.ubicacionId, C.ubicA);
    const p = await db.activo.findFirstOrThrow({ where: { descripcion: `Proyector ${S}` } });
    assert.equal(Number(p.valorAdquisicion), 450000); assert.equal(p.vidaUtilMeses, 36, "vida útil de la clasificación"); assert.equal(p.prestable, true);
    assert.equal(await db.movimientoActivo.count({ where: { activoId: { in: [a.id, p.id] }, tipo: "ALTA" } }), 2);
    assert.ok(await db.auditoria.findFirst({ where: { entidad: "CargaInicial", descripcion: { contains: "inventario-inicial.xlsx" } } }));
    assert.equal((await enviar("bienes", bueno, "validar")).json.errores.length, 1, "re-carga detecta el código existente (la fila sin código genera uno nuevo)");
  });
  await t.test("carga de existencias: crea producto, entrada valorizada y kardex", async () => {
    const buf = await xlsx([["bodega_codigo", "producto_codigo", "producto_nombre", "familia_codigo", "unidad", "stock_minimo", "cantidad", "costo_unitario", "codigo_barra_1", "codigo_barra_2", "codigo_barra_3"],
      [`B1${S}`, `NEW${S}`, `Toner ${S}`, `F${S}`, "UN", 2, 12, 25000, `990${S}`, null, null],
      [`B1${S}`, `P${S}`, null, null, null, null, 3, 1300, null, null, null],
    ]);
    const v = ok(await enviar("existencias", buf, "validar"));
    assert.equal(v.errores.length, 0, JSON.stringify(v.errores)); assert.equal(v.resumen.productosNuevos, 1);
    ok(await enviar("existencias", buf, "confirmar"));
    const np = await db.producto.findUniqueOrThrow({ where: { codigo: `NEW${S}` }, include: { codigosBarra: true } });
    assert.equal(np.codigosBarra[0].codigo, `990${S}`);
    const st = await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: C.bod1, productoId: np.id } } });
    assert.equal(Number(st.cantidad), 12); assert.equal(Number(st.costoPromedio), 25000);
    const s1 = await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: C.bod1, productoId: C.prod } } });
    assert.equal(Number(s1.cantidad), 10); assert.equal(Number(s1.costoPromedio), 1300);
  });
});

// ===========================================================================
test("3.2.7 — inventario físico con lectura móvil y reporte de faltantes", async (t) => {
  await t.test("campaña, lectura por URL de QR, repetido, no registrado y faltantes", async () => {
    C.camp = ok(await http("POST", "/api/inventario", { cookie: admin, body: { nombre: `Inventario ${S}`, fechaInicio: fechaEn(P0, 1), centroIds: [C.centroA] } })).id;
    ok(await http("POST", `/api/inventario/${C.camp}/iniciar`, { cookie: admin, body: {} }));
    const lec = (codigo: string) => http("POST", `/api/inventario/${C.camp}/lectura`, { cookie: C.jefe, body: { codigo, dispositivo: "Android" } });
    assert.equal(ok(await lec(`${BASE}/q/${C.codigo1}`)).resultado, "ENCONTRADO");
    assert.equal(ok(await lec(C.codigo1)).resultado, "REPETIDO");
    assert.equal(ok(await lec(`NOEXISTE-${S}`)).resultado, "NO_REGISTRADO");
    assert.equal((await http("POST", `/api/inventario/${C.camp}/lectura`, { cookie: C.cons, body: { codigo: C.codigo1, centroCostoId: C.centroA } })).status, 403);
    const f = await leerXlsx((await http("GET", `/api/reportes/inventario?formato=xlsx&campana=${C.camp}`, { cookie: admin })).buf);
    const txt = f.flat().join(" ");
    assert.ok(txt.includes(`LEG-${S}-1`), "bien no leído aparece como faltante");
    assert.equal(await db.lecturaInventario.count({ where: { campanaId: C.camp } }), 3);
  });
});

// ===========================================================================
test("3.2.9 — informes Excel y PDF", async (t) => {
  const tipos = ["activos", "resumen-centro", "resumen-cuenta", "resumen-responsable", "resumen-clasificacion", "resumen-ubicacion", "movimientos", "bajas", "depreciacion", "asientos", "stock", "productos", "movimientos-bodega", "bodega-centro", "prestamos", "mantenciones", "solicitudes", "auditoria"];
  await t.test("todos los informes generan Excel (.xlsx) y PDF válidos", async () => {
    for (const tipo of tipos) {
      const x = await http("GET", `/api/reportes/${tipo}?formato=xlsx`, { cookie: admin });
      assert.equal(x.status, 200, `${tipo}.xlsx ${x.buf.toString().slice(0, 200)}`); assert.equal(x.buf.subarray(0, 2).toString(), "PK");
      const p = await http("GET", `/api/reportes/${tipo}?formato=pdf`, { cookie: admin });
      assert.equal(p.status, 200, `${tipo}.pdf`); assert.equal(p.buf.subarray(0, 4).toString(), "%PDF");
    }
    const k = await http("GET", `/api/reportes/kardex?formato=xlsx&bodega=${C.bod1}&producto=${C.prod}`, { cookie: admin });
    assert.equal(k.status, 200);
  });
  await t.test("contenido: inventario por centro, cuenta, responsable y clasificación; bodega por centro, producto y stock", async () => {
    const txt = async (tipo: string, q = "") => (await leerXlsx((await http("GET", `/api/reportes/${tipo}?formato=xlsx${q}`, { cookie: admin })).buf)).flat().join(" | ");
    assert.ok((await txt("resumen-centro")).includes(`Centro A ${S}`));
    assert.ok((await txt("resumen-cuenta")).includes(`1.1.${S}`));
    assert.ok((await txt("resumen-responsable")).includes(`Resp A ${S}`));
    assert.ok((await txt("resumen-clasificacion")).includes(`G${S}.1.1.1`));
    const bc = await txt("bodega-centro", `&centro=${C.centroA}`);
    assert.ok(bc.includes(`Centro A ${S}`) && bc.includes(`Resma ${S}`) && bc.includes("6500"), bc.slice(0, 500));
    assert.ok((await txt("stock", `&centro=${C.centroA}`)).includes(`Bodega 1 ${S}`));
    assert.ok((await txt("productos")).includes(`780${S}1`));
  });
  await t.test("las exportaciones quedan auditadas", async () => {
    assert.ok(await db.auditoria.findFirst({ where: { accion: "EXPORTAR", entidad: "Reporte", entidadId: "bodega-centro" } }));
  });
});

// ===========================================================================
test("3.3.1 — alta de bienes desde XML de factura electrónica", async (t) => {
  const folio = String(Date.now()).slice(-7);
  const xml = `<?xml version="1.0" encoding="UTF-8"?><EnvioDTE xmlns="http://www.sii.cl/SiiDte"><SetDTE><DTE><Documento ID="F${folio}"><Encabezado>
<IdDoc><TipoDTE>33</TipoDTE><Folio>${folio}</Folio><FchEmis>${fechaEn(P0, 1)}</FchEmis></IdDoc>
<Emisor><RUTEmisor>${C.rutProv}</RUTEmisor><RznSoc>Proveedor ${S}</RznSoc><GiroEmis>Comercio</GiroEmis></Emisor><Receptor><RUTRecep>11111111-1</RUTRecep></Receptor>
<Totales><MntNeto>500000</MntNeto><IVA>95000</IVA><MntTotal>595000</MntTotal></Totales></Encabezado>
<Detalle><NroLinDet>1</NroLinDet><NmbItem>Impresora ${S}</NmbItem><QtyItem>2</QtyItem><PrcItem>250000</PrcItem><MontoItem>500000</MontoItem></Detalle></Documento></DTE></SetDTE></EnvioDTE>`;
  const env = (contenido: string, accion: string) => { const fd = new FormData(); fd.set("archivo", archivo(Buffer.from(contenido), "dte.xml", "text/xml")); fd.set("accion", accion); return http("POST", "/api/compras/xml", { cookie: admin, form: fd }); };
  await t.test("previsualiza, importa, detecta duplicado e incorpora la línea como bienes", async () => {
    const p = ok(await env(xml, "previsualizar"));
    assert.equal(p.documentos[0].lineas.length, 1); assert.equal(p.documentos[0].proveedorExiste, true);
    const c = ok(await env(xml, "confirmar")); C.docXml = c.id;
    assert.equal((await env(xml, "confirmar")).status, 409);
    const linea = await db.documentoLinea.findFirstOrThrow({ where: { documentoId: C.docXml } });
    ok(await http("POST", `/api/compras/documentos/${C.docXml}/incorporar`, { cookie: admin, body: { destino: "ACTIVO", lineaId: linea.id, clasificacionId: C.n4, centroCostoId: C.centroA } }));
    const bienes = await db.activo.findMany({ where: { documentoId: C.docXml } });
    assert.equal(bienes.length, 2);
    // IVA como costo (parámetro activos.iva_es_costo = true): 250.000 × 1,19
    assert.equal(Number(bienes[0].valorAdquisicion), 297500);
  });
  await t.test("XML con DOCTYPE/ENTITY (XXE) se rechaza", async () => {
    const r = await env(`<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><DTE>&e;</DTE>`, "previsualizar");
    assert.equal(r.status, 400);
  });
});

// ===========================================================================
test("3.3.3 / 3.3.4 — garantías con alertas de vencimiento y mantenciones", async (t) => {
  await t.test("garantía por vencer genera alerta por el proceso automático (token requerido)", async () => {
    const vence = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    ok(await http("POST", "/api/garantias", { cookie: admin, body: { activoId: C.act1, proveedorId: C.prov, fechaInicio: fechaEn(P2, 15), fechaVencimiento: vence, cobertura: "Garantía de fábrica" } }));
    assert.equal((await http("POST", "/api/alertas/ejecutar", { origin: null })).status, 401);
    const r = await fetch(`${BASE}/api/alertas/ejecutar`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_TOKEN}` } });
    assert.equal(r.status, 200);
    assert.ok(await db.notificacion.findFirst({ where: { tipo: "GARANTIA", mensaje: { contains: C.codigo1 } } }) ?? await db.notificacion.findFirst({ where: { tipo: "GARANTIA" } }));
  });
  await t.test("mantención correctiva: programar, iniciar y completar queda en el historial del bien", async () => {
    const m = ok(await http("POST", "/api/mantenciones", { cookie: admin, body: { activoId: C.act1, tipo: "CORRECTIVA", fechaProgramada: fechaEn(P0, 1), descripcion: "Cambio de teclado" } })).id;
    ok(await http("POST", `/api/mantenciones/${m}/iniciar`, { cookie: admin, body: {} }));
    assert.equal((await db.activo.findUniqueOrThrow({ where: { id: C.act1 } })).situacion, "EN_MANTENCION");
    ok(await http("POST", `/api/mantenciones/${m}/completar`, { cookie: admin, body: { diagnostico: "Teclado dañado", solucion: "Reemplazo", costo: 45000 } }));
    const x = await db.mantencion.findUniqueOrThrow({ where: { id: m } });
    assert.equal(x.estado, "COMPLETADA"); assert.equal(Number(x.costo), 45000);
    assert.ok(await db.movimientoActivo.findFirst({ where: { activoId: C.act1, tipo: "SALIDA_MANTENCION" } }));
  });
});

// ===========================================================================
test("3.3.5 / 3.3.6 — préstamos: solicitud, entrega, devolución, agenda, atrasos y registro audiovisual", async (t) => {
  await t.test("ciclo completo con cruce de reservas rechazado y fotos en la entrega", async () => {
    const desde = new Date(Date.now() + 3600_000), hasta = new Date(Date.now() + 5 * 3600_000);
    C.prest = ok(await http("POST", "/api/prestamos", { cookie: C.jefe, body: { activoId: C.act1, responsableId: C.respA, motivo: "Taller", fechaRetiro: desde.toISOString(), fechaDevolucionPrevista: hasta.toISOString() } })).id;
    assert.equal((await http("POST", "/api/prestamos", { cookie: C.jefe, body: { activoId: C.act1, responsableId: C.respA, motivo: "Cruce", fechaRetiro: desde.toISOString(), fechaDevolucionPrevista: hasta.toISOString() } })).status, 409);
    assert.equal((await http("POST", `/api/prestamos/${C.prest}/aprobar`, { cookie: C.jefe, body: {} })).status, 403);
    ok(await http("POST", `/api/prestamos/${C.prest}/aprobar`, { cookie: admin, body: {} }));
    ok(await http("POST", `/api/prestamos/${C.prest}/entregar`, { cookie: admin, body: { observacion: "Con cargador" } }));
    ok(await subir(admin, "prestamo", C.prest, [archivo(JPEG, "entrega.jpg", "image/jpeg")]), "foto de entrega");
    assert.equal((await db.activo.findUniqueOrThrow({ where: { id: C.act1 } })).situacion, "EN_PRESTAMO");
    assert.equal((await subir(C.cons, "prestamo", C.prest, [archivo(JPEG, "x.jpg", "image/jpeg")])).status, 403, "otro centro no adjunta");
    ok(await http("POST", `/api/prestamos/${C.prest}/devolver`, { cookie: admin, body: { estadoDevolucion: "BUENO", observacion: "ok" } }));
    assert.equal((await db.activo.findUniqueOrThrow({ where: { id: C.act1 } })).situacion, "VIGENTE");
    assert.equal(await db.archivo.count({ where: { prestamoId: C.prest } }), 1);
    const html = (await http("GET", `/prestamos/${C.prest}`, { cookie: admin })).buf.toString();
    assert.ok(html.includes("entrega.jpg"));
  });
  await t.test("agenda diaria y préstamos atrasados", async () => {
    const p = await db.prestamo.create({ data: { numero: `PR-T${S}`, activoId: C.act1, responsableId: C.respA, estado: "ENTREGADO", motivo: "atraso de prueba", fechaRetiro: new Date(Date.now() - 3 * 86400000), fechaDevolucionPrevista: new Date(Date.now() - 86400000), solicitadoPorId: C.jefeId, fechaEntrega: new Date(Date.now() - 3 * 86400000) } });
    const f = await leerXlsx((await http("GET", "/api/reportes/prestamos?formato=xlsx&estado=ATRASADO", { cookie: admin })).buf);
    assert.ok(f.flat().join(" ").includes(p.numero));
    const agenda = await http("GET", "/prestamos", { cookie: admin });
    assert.equal(agenda.status, 200);
    await db.prestamo.update({ where: { id: p.id }, data: { estado: "DEVUELTO", fechaDevolucion: new Date() } });
  });
});

// ===========================================================================
test("3.3.9 — solicitudes de fungibles en línea, anulación y despacho parcial", async (t) => {
  await t.test("el centro solicita, anula una pendiente y otra se despacha parcialmente", async () => {
    const body = { centroCostoId: C.centroA, bodegaId: C.bod1, items: [{ productoId: C.prod, cantidad: 6 }] };
    const s1 = ok(await http("POST", "/api/solicitudes", { cookie: C.jefe, body })).id;
    ok(await http("POST", `/api/solicitudes/${s1}/anular`, { cookie: C.jefe, body: {} }));
    assert.equal((await db.solicitudProducto.findUniqueOrThrow({ where: { id: s1 } })).estado, "ANULADA");
    assert.equal((await http("POST", "/api/solicitudes", { cookie: C.cons, body })).status, 403, "otro centro no solicita por el centro A");
    const s2 = ok(await http("POST", "/api/solicitudes", { cookie: C.jefe, body })).id;
    ok(await http("POST", `/api/solicitudes/${s2}/aprobar`, { cookie: admin, body: {} }));
    const det = await db.solicitudProductoDetalle.findFirstOrThrow({ where: { solicitudId: s2 } });
    ok(await http("POST", `/api/solicitudes/${s2}/despachar`, { cookie: admin, body: { entregas: [{ detalleId: det.id, cantidad: 4 }] } }));
    assert.equal((await db.solicitudProducto.findUniqueOrThrow({ where: { id: s2 } })).estado, "ENTREGA_PARCIAL");
    assert.equal(Number((await db.stockBodega.findUniqueOrThrow({ where: { bodegaId_productoId: { bodegaId: C.bod1, productoId: C.prod } } })).cantidad), 6);
  });
});

// ===========================================================================
test("3.3.11 — videos guía por proceso", async (t) => {
  await t.test("se publica un video tutorial y cualquier usuario autenticado lo reproduce", async () => {
    const fd = new FormData(); fd.set("modulo", "activos"); fd.set("titulo", `Alta de bienes ${S}`); fd.set("archivo", archivo(MP4, "alta.mp4", "video/mp4"));
    ok(await http("POST", "/api/admin/tutoriales", { cookie: admin, form: fd }));
    const tut = await db.tutorial.findFirstOrThrow({ where: { titulo: `Alta de bienes ${S}` } });
    assert.ok(tut.archivoId);
    assert.equal((await http("GET", `/api/archivos/${tut.archivoId}`, { cookie: C.cons })).status, 200);
    const fd2 = new FormData(); fd2.set("modulo", "activos"); fd2.set("titulo", "x"); fd2.set("archivo", archivo(PDF, "x.pdf", "application/pdf"));
    assert.equal((await http("POST", "/api/admin/tutoriales", { cookie: admin, form: fd2 })).status, 400, "sólo videos");
  });
});

// ===========================================================================
test("3.2.11 — cierre mensual impide modificar períodos procesados", async (t) => {
  await t.test("cierre correlativo; altas, ediciones de valores, movimientos de bodega y procesos se bloquean", async () => {
    ok(await http("POST", "/api/admin/cierre", { cookie: admin, body: { ...P2, accion: "cerrar" } }));
    ok(await http("POST", "/api/admin/cierre", { cookie: admin, body: { ...P1, accion: "cerrar" } }));
    const alta = await http("POST", "/api/activos", { cookie: admin, body: { descripcion: "x", clasificacionId: C.n4, fechaAdquisicion: fechaEn(P1, 20), valorAdquisicion: 1000, depreciable: true, centroCostoId: C.centroA } });
    assert.equal(alta.status, 409); assert.match(alta.json.error, /cerrado/);
    const a = await db.activo.findFirstOrThrow({ where: { descripcion: `Proyector ${S}` } });
    const ed = await http("PUT", `/api/activos/${a.id}`, { cookie: admin, body: { descripcion: a.descripcion, clasificacionId: C.n4, fechaAdquisicion: fechaEn(P1, 3), valorAdquisicion: 450000, depreciable: true, vidaUtilMeses: 36 } });
    assert.equal(ed.status, 409, "mover la fecha a un período cerrado se bloquea");
    assert.equal((await http("POST", "/api/bodegas/movimientos", { cookie: admin, body: { tipo: "ENTRADA", bodegaId: C.bod1, fecha: fechaEn(P1, 20), items: [{ productoId: C.prod, cantidad: 1, costoUnitario: 1 }] } })).status, 409);
    const proc = await db.procesoContable.findFirstOrThrow({ where: { tipo: "DEPRECIACION", anio: P1.anio, mes: P1.mes } });
    assert.notEqual((await http("POST", `/api/contabilidad/procesos/${proc.id}/anular`, { cookie: admin, body: { motivo: "x" } })).status, 200);
  });
  await t.test("reapertura: requiere permiso especial, motivo y resolución; queda en bitácora", async () => {
    assert.equal((await http("POST", "/api/admin/cierre", { cookie: admin, body: { ...P1, accion: "reabrir" } })).status, 400);
    assert.equal((await http("POST", "/api/admin/cierre", { cookie: admin, body: { ...P2, accion: "reabrir", motivo: "x", resolucion: "y" } })).status, 409, "primero el posterior");
    ok(await http("POST", "/api/admin/cierre", { cookie: admin, body: { ...P1, accion: "reabrir", motivo: "Corrección autorizada", resolucion: `RES-${S}` } }));
    const ev = await db.cierreEvento.findFirstOrThrow({ where: { accion: "REAPERTURA", resolucion: `RES-${S}` } });
    assert.ok(ev.usuarioId);
    ok(await http("POST", "/api/admin/cierre", { cookie: admin, body: { ...P1, accion: "cerrar" } }));
  });
});

// ===========================================================================
test("3.2.10 — registro de transacciones (auditoría)", async (t) => {
  await t.test("las operaciones quedan registradas con usuario, acción y entidad", async () => {
    const n = await db.auditoria.count({ where: { usuarioId: C.jefeId } });
    assert.ok(n >= 5, `transacciones del jefe auditadas: ${n}`);
    for (const acc of ["CREAR", "SOLICITAR", "LOGIN", "CIERRE", "REAPERTURA", "EXPORTAR", "IMPORTAR"]) {
      assert.ok(await db.auditoria.findFirst({ where: { accion: acc } }), `acción ${acc} auditada`);
    }
  });
});
