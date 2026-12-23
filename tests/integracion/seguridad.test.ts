/**
 * Pruebas de las correcciones de seguridad (docs/SEGURIDAD.md). Mismos requisitos que sistema.test.ts.
 * Las de privilegios se conectan como operix_app: aplique antes scripts/rol-aplicacion.sql en la base de pruebas
 * e indique esa conexión en APP_DATABASE_URL.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomInt } from "node:crypto";
import { crearPrisma, type Tx } from "../../src/lib/db";
import { notificar } from "../../src/lib/notificaciones";

const BASE = (process.env.OPERIX_URL || "http://localhost:3000").replace(/\/$/, "");
const DB_URL = process.env.DATABASE_URL || "";
if (!/test/i.test(new URL(DB_URL.replace(/^postgresql:/, "http:")).pathname)) throw new Error("Sólo contra una base cuyo nombre contenga 'test'");
const db = crearPrisma(DB_URL);
const app = process.env.APP_DATABASE_URL ? crearPrisma(process.env.APP_DATABASE_URL) : null;
const S = Date.now().toString(36);
const TMP = `Temporal${S}9A`, DEF = `Definitiva${S}7B`;
const nuevaIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

interface R { status: number; json: any; cookies: Record<string, string>; ms: number }
async function http(method: string, path: string, o: { cookie?: string; body?: unknown; ip?: string } = {}): Promise<R> {
  const h: Record<string, string> = { origin: BASE };
  if (o.cookie) h.cookie = o.cookie;
  if (o.ip) h["x-forwarded-for"] = h["cf-connecting-ip"] = o.ip;
  if (o.body !== undefined) h["content-type"] = "application/json";
  const t = performance.now();
  const r = await fetch(BASE + path, { method, headers: h, body: o.body === undefined ? undefined : JSON.stringify(o.body), redirect: "manual" });
  const txt = await r.text();
  const cookies = Object.fromEntries(r.headers.getSetCookie().map((c) => { const p = c.split(";")[0]; return [p.slice(0, p.indexOf("=")), p]; }));
  return { status: r.status, json: r.headers.get("content-type")?.includes("json") ? JSON.parse(txt) : null, cookies, ms: performance.now() - t };
}
const entrar = (email: string, password: string, ip = nuevaIp(), cookie?: string) => http("POST", "/api/auth/login", { body: { email, password }, ip, cookie });
const ses = (r: R) => { assert.equal(r.status, 200, JSON.stringify(r.json)); return r.cookies.operix_session; };
const vive = async (c: string) => (await http("GET", "/api/notificaciones", { cookie: c })).status;

let admin = "", rolId = 0, n = 0;
/** Usuario nuevo con su contraseña definitiva. */
async function usuario() {
  const email = `seg-${S}-${++n}@prueba.cl`;
  const r = await http("POST", "/api/admin/usuarios", { cookie: admin, body: { nombre: `Seg ${n}`, email, rolId, centros: [], clave: TMP } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const c = await http("POST", "/api/auth/clave", { cookie: ses(await entrar(email, TMP)), body: { actual: TMP, nueva: DEF } });
  assert.equal(c.status, 200, JSON.stringify(c.json));
  return { id: r.json.id as number, email };
}

before(async () => {
  admin = ses(await entrar(process.env.ADMIN_EMAIL!, process.env.ADMIN_INITIAL_PASSWORD!));
  rolId = (await db.rol.findUniqueOrThrow({ where: { codigo: "CONSULTA" } })).id;
});
after(async () => { await db.$disconnect(); await app?.$disconnect(); });

test("sesiones", async (t) => {
  await t.test("cambiar la contraseña cierra todas las sesiones y renueva el token actual", async () => {
    const u = await usuario();
    const [a, b, c] = [ses(await entrar(u.email, DEF)), ses(await entrar(u.email, DEF)), ses(await entrar(u.email, DEF))];
    assert.deepEqual(await Promise.all([a, b, c].map(vive)), [200, 200, 200]);
    const r = await http("POST", "/api/auth/clave", { cookie: a, body: { actual: DEF, nueva: `${DEF}x` } });
    const nueva = ses(r);
    assert.notEqual(nueva, a);
    assert.deepEqual(await Promise.all([a, b, c].map(vive)), [401, 401, 401], "los tokens anteriores dejan de servir");
    assert.equal(await vive(nueva), 200);
    assert.equal(await db.sesion.count({ where: { usuarioId: u.id } }), 1);
    assert.equal((await entrar(u.email, DEF)).status, 401);
  });
  await t.test("restablecerla desde administración también las cierra", async () => {
    const u = await usuario();
    const [a, b] = [ses(await entrar(u.email, DEF)), ses(await entrar(u.email, DEF))];
    assert.equal((await http("POST", `/api/admin/usuarios/${u.id}/clave`, { cookie: admin, body: { clave: `${TMP}z` } })).status, 200);
    assert.deepEqual(await Promise.all([a, b].map(vive)), [401, 401]);
    assert.equal((await entrar(u.email, `${TMP}z`)).json.debeCambiarClave, true);
  });
  await t.test("cerrar sesión termina sólo la propia", async () => {
    const u = await usuario();
    const [a, b] = [ses(await entrar(u.email, DEF)), ses(await entrar(u.email, DEF))];
    assert.equal((await http("POST", "/api/auth/logout", { cookie: a })).status, 200);
    assert.deepEqual([await vive(a), await vive(b)], [401, 200]);
  });
  await t.test("un ingreso simultáneo con la contraseña antigua no sobrevive al cambio", async () => {
    const u = await usuario();
    const a = ses(await entrar(u.email, DEF));
    const [cambio, ...ingresos] = await Promise.all([
      http("POST", "/api/auth/clave", { cookie: a, body: { actual: DEF, nueva: `${DEF}y` } }),
      ...Array.from({ length: 6 }, () => entrar(u.email, DEF)),
    ]);
    assert.equal(cambio.status, 200);
    for (const r of ingresos) if (r.status === 200) assert.equal(await vive(r.cookies.operix_session), 401);
  });
  await t.test("la contraseña actual también tiene límite de intentos", async () => {
    const u = await usuario();
    const a = ses(await entrar(u.email, DEF));
    const probar = (actual: string) => http("POST", "/api/auth/clave", { cookie: a, body: { actual, nueva: `${DEF}w` } });
    for (let i = 0; i < 5; i++) assert.equal((await probar("mala")).status, 400);
    assert.equal((await probar(DEF)).status, 429);
  });
});

test("ingreso: fuerza bruta, enumeración y bloqueo por terceros", async (t) => {
  const u = await usuario();
  await t.test("un tercero que falla queda bloqueado él, no el dueño de la cuenta", async () => {
    const atacante = nuevaIp();
    for (let i = 0; i < 5; i++) assert.equal((await entrar(u.email, "mala", atacante)).status, 401);
    assert.equal((await entrar(u.email, DEF, atacante)).status, 423, "ni con la contraseña correcta");
    ses(await entrar(u.email, DEF));
  });
  await t.test("ataque distribuido: el equipo conocido sigue ingresando; uno desconocido espera", async () => {
    const { operix_equipo: equipo } = (await entrar(u.email, DEF)).cookies;
    assert.ok(equipo);
    await entrar(u.email, "mala");
    const h = createHash("sha256").update(u.email).digest("hex").slice(0, 32);
    await db.limiteIngreso.update({ where: { clave: `cuenta:${h}` }, data: { cuenta: 50 } });
    assert.equal((await entrar(u.email, DEF)).status, 423);
    ses(await entrar(u.email, DEF, nuevaIp(), equipo));
    const otro = await usuario();
    const ajeno = (await entrar(otro.email, DEF)).cookies.operix_equipo;
    assert.equal((await entrar(u.email, DEF, nuevaIp(), ajeno)).status, 423, "el comprobante de otra cuenta no sirve");
    assert.equal((await http("GET", "/api/notificaciones", { cookie: equipo })).status, 401, "el comprobante no da acceso");
  });
  await t.test("el administrador puede desbloquear", async () => {
    assert.equal((await http("POST", `/api/admin/usuarios/${u.id}/desbloquear`, { cookie: admin, body: {} })).status, 200);
    ses(await entrar(u.email, DEF));
  });
  await t.test("solicitudes simultáneas no eluden el límite", async () => {
    const ip = nuevaIp();
    const r = await Promise.all(Array.from({ length: 15 }, () => entrar(u.email, "mala", ip)));
    assert.equal(r.filter((x) => x.status === 401).length, 5);
    assert.equal(r.filter((x) => x.status === 423).length, 10);
  });
  await t.test("probar muchas cuentas desde una dirección se frena (429) y no llena la auditoría", async () => {
    const ip = nuevaIp();
    const r = await Promise.all(Array.from({ length: 30 }, (_, i) => entrar(`rocio${i}-${S}@prueba.cl`, "x", ip)));
    assert.ok(r.every((x) => x.status === 401));
    const antes = await db.auditoria.count({ where: { ip } });
    assert.equal(antes, 30);
    for (let i = 0; i < 5; i++) assert.equal((await entrar(`otro${i}-${S}@prueba.cl`, "x", ip)).status, 429);
    assert.equal(await db.auditoria.count({ where: { ip } }), antes);
  });
  await t.test("la cuenta registrada y la inexistente responden igual, también al bloquearse", async () => {
    const [ipA, ipB] = [nuevaIp(), nuevaIp()];
    for (let i = 0; i < 7; i++) {
      const [a, b] = [await entrar(u.email, "mala", ipA), await entrar(`fantasma-${S}@prueba.cl`, "mala", ipB)];
      assert.equal(a.status, b.status, `intento ${i + 1}`);
      assert.equal(a.status, i < 5 ? 401 : 423);
      assert.equal(a.json.error.replace(/\d+:\d+/, ""), b.json.error.replace(/\d+:\d+/, ""));
      assert.deepEqual(Object.keys(a.cookies), Object.keys(b.cookies));
    }
  });
  await t.test("la cuenta inexistente no responde más rápido", async () => {
    const x = await usuario(); const a: number[] = [], b: number[] = [];
    for (let i = 0; i < 9; i++) { a.push((await entrar(x.email, "mala")).ms); b.push((await entrar(`nadie${i}-${S}@prueba.cl`, "mala")).ms); }
    const med = (v: number[]) => v.sort((p, q) => p - q)[4];
    assert.ok(Math.abs(med(a) - med(b)) < med(a) * 0.3, `registrada ${med(a).toFixed(0)} ms, inexistente ${med(b).toFixed(0)} ms`);
  });
  await t.test("una cuenta desactivada no se revela sin la contraseña correcta", async () => {
    const x = await usuario();
    await db.usuario.update({ where: { id: x.id }, data: { activo: false } });
    assert.equal((await entrar(x.email, "mala")).status, 401);
    assert.equal((await entrar(x.email, DEF)).status, 403);
  });
  await t.test("ingresar correctamente no consume el cupo de la dirección", async () => {
    const x = await usuario(); const ip = nuevaIp();
    for (let i = 0; i < 3; i++) ses(await entrar(x.email, DEF, ip));
    assert.equal((await db.limiteIngreso.findUniqueOrThrow({ where: { clave: `ip:${ip}` } })).cuenta, 0);
  });
});

test("notificaciones", async (t) => {
  await t.test("el resumen exige sesión y contraseña definitiva", async () => {
    assert.equal((await http("GET", "/api/notificaciones?resumen=1")).status, 401);
    assert.equal((await http("GET", "/api/notificaciones?resumen=1", { cookie: "operix_session=inventada" })).status, 401);
    const u = await usuario();
    await http("POST", `/api/admin/usuarios/${u.id}/clave`, { cookie: admin, body: { clave: TMP } });
    assert.equal((await http("GET", "/api/notificaciones?resumen=1", { cookie: ses(await entrar(u.email, TMP)) })).status, 403);
  });
  await t.test("el resumen cuenta sólo lo propio, respeta la expiración y no renueva la sesión", async () => {
    const u = await usuario(); const c = ses(await entrar(u.email, DEF));
    const id = createHash("sha256").update(c.slice(c.indexOf("=") + 1)).digest("hex");
    const resumen = () => http("GET", "/api/notificaciones?resumen=1", { cookie: c });
    await db.notificacion.createMany({ data: ["a", "b"].map((x) => ({ usuarioId: u.id, clave: x, tipo: "T", titulo: x, mensaje: x, leida: x === "b" })) });
    assert.deepEqual((await resumen()).json, { noLeidas: 1 });
    const poco = new Date(Date.now() + 3600_000);
    await db.sesion.updateMany({ where: { usuarioId: u.id }, data: { expiraEn: poco } });
    await resumen();
    assert.equal((await db.sesion.findUniqueOrThrow({ where: { id } })).expiraEn.getTime(), poco.getTime());
    await http("GET", "/api/notificaciones", { cookie: c });
    assert.ok((await db.sesion.findUniqueOrThrow({ where: { id } })).expiraEn > poco, "el uso real sí la renueva");
    await db.sesion.updateMany({ where: { usuarioId: u.id }, data: { expiraEn: new Date(Date.now() - 1000) } });
    assert.equal((await resumen()).status, 401);
  });
  await t.test("una alerta diaria sin leer se actualiza en vez de repetirse", async () => {
    const u = await usuario();
    const avisar = (dia: string, mensaje: string) => notificar(db, [u.id, u.id], { clave: `stock:1:2:${dia}`, agrupar: "stock:1:2:", tipo: "T", titulo: "Stock", mensaje });
    assert.equal(await avisar("2026-01-01", "quedan 3"), 1);
    assert.equal(await avisar("2026-01-02", "quedan 2"), 0);
    const v = await db.notificacion.findMany({ where: { usuarioId: u.id } });
    assert.deepEqual(v.map((x) => x.mensaje), ["quedan 2"]);
    await db.notificacion.updateMany({ where: { usuarioId: u.id }, data: { leida: true } });
    assert.equal(await avisar("2026-01-03", "quedan 1"), 1, "ya leída: se avisa de nuevo");
  });
});

class Revertir extends Error {}
/** Ejecuta algo que debe fallar, sin dejar rastro aunque no falle. */
const rechaza = (sql: string, patron: RegExp, cliente = db) => assert.rejects(
  cliente.$transaction(async (tx: Tx) => { await tx.$executeRawUnsafe(sql); throw new Revertir("se permitió"); }), patron, sql);

test("PostgreSQL: auditoría inalterable y privilegios mínimos", async (t) => {
  const inmutable = /sólo inserción/;
  await t.test("ni el dueño puede modificar, borrar o vaciar los historiales", async () => {
    for (const s of ["UPDATE auditoria SET accion = 'X'", "DELETE FROM auditoria", "TRUNCATE auditoria", "TRUNCATE movimientos_activo", "TRUNCATE usuarios CASCADE"]) await rechaza(s, inmutable);
    const g = await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int n FROM pg_trigger WHERE tgenabled = 'A' AND NOT tgisinternal`;
    assert.equal(g[0].n, 4, "disparadores siempre activos");
  });
  const o = { skip: app ? false : "falta APP_DATABASE_URL" };
  await t.test("operix_app no puede alterar historiales, estructura ni controles", o, async () => {
    const [yo] = await app!.$queryRaw<{ u: string; base: string; n: number }[]>`SELECT current_user::text u, current_database()::text base, (SELECT count(*)::int FROM auditoria) n`;
    assert.equal(yo.u, "operix_app");
    assert.equal(yo.base, new URL(DB_URL.replace(/^postgresql:/, "http:")).pathname.slice(1));
    assert.ok(yo.n > 0, "sí puede consultar la auditoría");
    const no = /permission denied|must be owner|must be able to/i;
    for (const s of [
      "UPDATE auditoria SET accion = 'X'", "DELETE FROM auditoria", "TRUNCATE auditoria", "DELETE FROM movimientos_activo", "UPDATE kardex SET id = id",
      "ALTER TABLE auditoria DISABLE TRIGGER ALL", "DROP TRIGGER trg_auditoria_inmutable ON auditoria", "DROP TABLE sesiones", "ALTER TABLE stock_bodega DROP CONSTRAINT chk_stock_no_negativo",
      "CREATE TABLE intrusa (id int)", "CREATE OR REPLACE FUNCTION operix_auditoria_inmutable() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END'",
      "SELECT * FROM _prisma_migrations", "CREATE ROLE intruso", "SET LOCAL session_replication_role = replica",
    ]) await rechaza(s, no, app!);
  });
  await t.test("operix_app no tiene atributos de administración ni omite RLS", o, async () => {
    const [r] = await db.$queryRaw<Record<string, boolean>[]>`SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolreplication, rolinherit FROM pg_roles WHERE rolname = 'operix_app'`;
    assert.ok(Object.values(r).every((x) => x === false), JSON.stringify(r));
  });
  await t.test("se conservan las restricciones de integridad", async () => {
    const [r] = await db.$queryRaw<{ f: number; c: number; invalidas: number }[]>`SELECT count(*) FILTER (WHERE contype = 'f')::int f, count(*) FILTER (WHERE contype = 'c')::int c, count(*) FILTER (WHERE NOT convalidated)::int invalidas FROM pg_constraint WHERE connamespace = 'public'::regnamespace`;
    assert.deepEqual(r, { f: 94, c: 21, invalidas: 0 });
  });
});
