import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verificarPassword } from "../src/lib/clave";
import { instanteLocal, leerFechaHora, partesLocales, ZONA } from "../src/lib/zona";
import { fmtFechaHora } from "../src/lib/format";

const iso = (d: Date) => d.toISOString();
// Creado con @node-rs/argon2 2.2.2, la biblioteca usada antes.
const ANTERIOR = "$argon2id$v=19$m=19456,t=2,p=1$oqYiJhTsqu9wKr3Bo3dVyQ$OMElOjojWA0Mi0VUHD5dqlRUjOk5IyfnJ9PNQWyfcXA";
const enSantiago = { skip: ZONA !== "America/Santiago" };

test("la noche de Chile sigue siendo el mismo día aunque en UTC ya sea el siguiente", enSantiago, () => {
  const p = partesLocales(new Date("2027-01-01T02:30:00Z"));
  assert.deepEqual([p.anio, p.mes, p.dia, p.hora, p.minuto], [2026, 12, 31, 23, 30]);
  assert.equal(fmtFechaHora("2027-01-01T02:30:00Z"), "31-12-2026 23:30");
});

test("hora local a instante en verano, invierno y con desborde de día", enSantiago, () => {
  assert.equal(iso(instanteLocal(2026, 12, 23, 10)), "2026-12-23T13:00:00.000Z");
  assert.equal(iso(instanteLocal(2026, 7, 1, 10)), "2026-07-01T14:00:00.000Z");
  assert.equal(iso(instanteLocal(2026, 12, 32)), "2027-01-01T03:00:00.000Z");
});

test("un formulario sin zona es hora local; con zona explícita se respeta", enSantiago, () => {
  assert.equal(iso(leerFechaHora("2026-12-23T10:00")), "2026-12-23T13:00:00.000Z");
  assert.equal(iso(leerFechaHora("2026-12-23T10:00:00.000Z")), "2026-12-23T10:00:00.000Z");
  assert.ok(Number.isNaN(leerFechaHora("ayer").getTime()));
});

test("contraseñas: formato estándar, verificación y compatibilidad con los hash anteriores", async () => {
  const h = await hashPassword("Clave-Segura-1ñ");
  assert.match(h, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.equal(await verificarPassword(h, "Clave-Segura-1ñ"), true);
  assert.equal(await verificarPassword(h, "clave-segura-1ñ"), false);
  assert.equal(await verificarPassword("texto", "x"), false);
  assert.equal(await verificarPassword(ANTERIOR, "Clave-Segura-1ñ"), true);
});
