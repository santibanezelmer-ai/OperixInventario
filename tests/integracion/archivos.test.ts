/** Almacenamiento de adjuntos y respaldo programado. Mismos requisitos que sistema.test.ts, más RESPALDO_TOKEN.
 * Con EN_CLOUDFLARE=1 comprueba además los topes de cloudflare/worker.ts. */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { crearPrisma } from "../../src/lib/db";

const BASE = (process.env.OPERIX_URL || "http://localhost:3000").replace(/\/$/, "");
const DB_URL = process.env.DATABASE_URL || "";
if (!/test/i.test(new URL(DB_URL.replace(/^postgresql:/, "http:")).pathname)) throw new Error("Sólo contra una base cuyo nombre contenga 'test'");
const db = crearPrisma(DB_URL);
after(() => db.$disconnect());
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

let cookie = "";
const pedir = (ruta: string, o: RequestInit = {}) => fetch(BASE + ruta, { ...o, headers: { origin: BASE, cookie, ...(o.headers as Record<string, string>) } });
const bytes = async (r: Response) => new Uint8Array(await r.arrayBuffer());
async function subirVideo(b: Buffer) {
  const fd = new FormData();
  fd.set("modulo", "activos"); fd.set("titulo", "Archivo grande"); fd.set("archivo", new File([new Uint8Array(b)], "grande.mp4", { type: "video/mp4" }));
  const r = await pedir("/api/admin/tutoriales", { method: "POST", body: fd });
  assert.equal(r.status, 200, await r.clone().text());
  return db.archivo.findFirstOrThrow({ orderBy: { id: "desc" } });
}
const video = (n: number) => { const b = randomBytes(n); b.write("ftyp", 4); return b; };

test("adjuntos grandes y respaldo", async (t) => {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { origin: BASE, "content-type": "application/json" }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_INITIAL_PASSWORD }) });
  assert.equal(r.status, 200);
  cookie = r.headers.getSetCookie().find((c) => c.startsWith("operix_session="))!.split(";")[0];
  const MB = 1024 * 1024;
  const contenido = video(3 * MB + 12345);
  const a = await subirVideo(contenido);

  await t.test("se recupera idéntico, completo y por tramos", async () => {
    assert.equal(sha(await bytes(await pedir(`/api/archivos/${a.id}`))), sha(contenido));
    for (const [i, f] of [[0, 0], [MB - 3, MB + 3], [MB, 2 * MB - 1], [10, 3 * MB + 5], [3 * MB, contenido.length - 1]]) {
      const x = await pedir(`/api/archivos/${a.id}`, { headers: { range: `bytes=${i}-${f}` } });
      assert.equal(x.status, 206);
      assert.equal(x.headers.get("content-range"), `bytes ${i}-${f}/${contenido.length}`);
      assert.equal(sha(await bytes(x)), sha(contenido.subarray(i, f + 1)), `tramo ${i}-${f}`);
    }
  });
  await t.test("admite 10 MB; en Cloudflare rechaza más antes de leerlo", async () => {
    const g = video(10 * MB);
    const b = await subirVideo(g);
    assert.equal(sha(await bytes(await pedir(`/api/archivos/${b.id}`))), sha(g));
    assert.equal((await pedir(`/api/archivos/${b.id}`, { method: "DELETE" })).status, 200);
    assert.equal((await pedir(`/api/archivos/${b.id}`)).status, 404);
    if (!process.env.EN_CLOUDFLARE) return;
    for (const [ruta, n] of [["/api/archivos", 12], ["/api/auth/login", 2]] as const) assert.equal((await pedir(ruta, { method: "POST", body: new Uint8Array(n * MB) })).status, 413, ruta);
  });
  await t.test("el respaldo exige su token y entrega el contenido íntegro", async () => {
    await db.archivo.update({ where: { id: a.id }, data: { createdAt: new Date(Date.now() - 3600_000) } });
    const lista = `/api/respaldo/archivos?desde=${a.id - 1}`, uno = `/api/respaldo/archivos/${a.id}`;
    // Ni una sesión de administrador ni otro token sirven.
    for (const authorization of ["", "Bearer x", `Bearer ${process.env.CRON_TOKEN}`]) for (const u of [lista, uno]) assert.equal((await pedir(u, { headers: { authorization } })).status, 401);
    const h = { authorization: `Bearer ${process.env.RESPALDO_TOKEN}` };
    const { archivos } = await (await pedir(lista, { headers: h })).json();
    assert.deepEqual(archivos[0], { id: a.id, rutaRelativa: a.rutaRelativa, sha256: sha(contenido), tamano: contenido.length });
    assert.equal(sha(await bytes(await pedir(uno, { headers: h }))), sha(contenido));
    assert.ok(await db.auditoria.findFirst({ where: { accion: "RESPALDO" } }), "queda en la auditoría");
  });
  await t.test("repone un adjunto perdido sólo con su contenido exacto y sin reemplazar", async () => {
    const h = { authorization: `Bearer ${process.env.RESPALDO_TOKEN}` };
    // El registro apunta a un archivo físico que no existe, como en un almacén nuevo tras una restauración.
    const perdido = await db.archivo.create({ data: { nombreOriginal: "p.mp4", rutaRelativa: `2020/01/${randomUUID()}.mp4`, mime: "video/mp4", tamano: contenido.length, sha256: sha(contenido), categoria: "VIDEO", subidoPorId: a.subidoPorId } });
    const uno = `/api/respaldo/archivos/${perdido.id}`;
    const poner = (b: Buffer, headers: Record<string, string> = h) => pedir(uno, { method: "PUT", body: new Uint8Array(b), headers });
    assert.equal((await pedir(uno, { headers: h })).status, 404);
    for (const authorization of ["", `Bearer ${process.env.CRON_TOKEN}`]) assert.equal((await poner(contenido, { authorization })).status, 401);
    const alterado = Buffer.from(contenido); alterado[MB] ^= 1;
    assert.equal((await poner(alterado)).status, 422);
    assert.equal((await poner(contenido.subarray(1))).status, 422);
    assert.equal((await pedir(uno, { headers: h })).status, 404, "nada quedó guardado");
    assert.deepEqual(await (await poner(contenido)).json(), { repuesto: true });
    assert.deepEqual(await (await poner(contenido)).json(), { repuesto: false });
    assert.equal(sha(await bytes(await pedir(uno, { headers: h }))), sha(contenido));
    assert.equal(await db.auditoria.count({ where: { accion: "RESTAURAR", entidadId: String(perdido.id) } }), 1);
  });
});
