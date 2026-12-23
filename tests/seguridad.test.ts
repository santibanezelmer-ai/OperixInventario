import { test } from "node:test";
import assert from "node:assert/strict";
import { DIAS_EQUIPO, emitirEquipo, leerEquipo, origenDe } from "../src/lib/limites";
import { HASH_FICTICIO, verificarPassword } from "../src/lib/clave";
import { Sondeo } from "../src/lib/sondeo";

test("origen: IPv4 tal cual e IPv6 agrupada por red /64", () => {
  assert.equal(origenDe("203.0.113.7"), "203.0.113.7");
  assert.equal(origenDe("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(origenDe("2001:db8:1:2:aaaa::1"), origenDe("2001:0DB8:1:2:bbbb:cccc:dddd:eeee"));
  assert.notEqual(origenDe("2001:db8:1:2::1"), origenDe("2001:db8:1:3::1"));
  assert.equal(origenDe("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(origenDe(null), null);
});

test("equipo conocido: sólo vale para su cuenta, su contraseña vigente y su plazo", () => {
  const u = { id: 7, passwordHash: "hash-a" };
  const c = emitirEquipo(u);
  assert.ok(leerEquipo(u, c));
  assert.equal(leerEquipo({ ...u, id: 8 }, c), null, "otra cuenta");
  assert.equal(leerEquipo({ ...u, passwordHash: "hash-b" }, c), null, "contraseña cambiada");
  assert.equal(leerEquipo(u, c, Date.now() + (DIAS_EQUIPO + 1) * 86400_000), null, "vencido");
  assert.equal(leerEquipo(u, c.replace(/\.[\w-]{16}\./, ".AAAAAAAAAAAAAAAA.")), null, "alterado");
  for (const x of [undefined, "", "x", "1.2.3"]) assert.equal(leerEquipo(u, x), null);
});

test("el hash ficticio exige el mismo trabajo que uno real y no corresponde a una clave usable", async () => {
  assert.match(HASH_FICTICIO, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.equal(await verificarPassword(HASH_FICTICIO, "operix-no-existe"), false);
});

const MIN = 60_000;
async function escenario(t: { mock: { timers: { enable(o: { apis: ("setTimeout" | "Date")[] }): void; tick(ms: number): void } } }) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const e = { visible: true, consultas: 0, falla: false };
  const s = new Sondeo({ consultar: async () => { e.consultas++; if (e.falla) throw new Error("x"); }, visible: () => e.visible, intervalo: 5 * MIN, inactividad: 10 * MIN, esperaMaxima: 30 * MIN });
  const pasar = async (minutos: number, activo = false) => { for (let i = 0; i < minutos; i++) { if (activo) s.actividad(); t.mock.timers.tick(MIN); await new Promise((r) => setImmediate(r)); } };
  s.revisar(); await pasar(0); await new Promise((r) => setImmediate(r));
  return { e, s, pasar };
}

test("sondeo: cada 5 minutos con uso, no cada minuto", async (t) => {
  const { e, s, pasar } = await escenario(t);
  assert.equal(e.consultas, 1);
  await pasar(60, true);
  assert.equal(e.consultas, 13);
  s.detener(); await pasar(60, true);
  assert.equal(e.consultas, 13, "detenido no consulta más");
});

test("sondeo: pestaña oculta no consulta; al volver consulta una vez si el dato está vencido", async (t) => {
  const { e, s, pasar } = await escenario(t);
  e.visible = false; s.volver(); await pasar(600);
  assert.equal(e.consultas, 1);
  e.visible = true; s.volver(); await pasar(1);
  assert.equal(e.consultas, 2);
  e.visible = false; s.volver(); e.visible = true; s.volver(); await pasar(1);
  assert.equal(e.consultas, 2, "cambiar de pestaña no repite la consulta");
});

test("sondeo: pantalla visible pero desatendida se detiene y se reanuda con la actividad", async (t) => {
  const { e, s, pasar } = await escenario(t);
  await pasar(12 * 60);
  assert.ok(e.consultas <= 3, `consultas en 12 horas sin uso: ${e.consultas}`);
  const antes = e.consultas;
  s.actividad(); await pasar(1);
  assert.equal(e.consultas, antes + 1);
});

test("sondeo: el dato recibido de otra pestaña evita la consulta; las fallas espacian los reintentos", async (t) => {
  const { e, s, pasar } = await escenario(t);
  for (let i = 0; i < 5; i++) { await pasar(4, true); s.recibido(); }
  assert.equal(e.consultas, 1);
  e.falla = true; await pasar(120, true);
  assert.ok(e.consultas <= 7, `consultas en 2 horas con fallas: ${e.consultas}`);
});
