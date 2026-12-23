import { test } from "node:test";
import assert from "node:assert/strict";
import { medidas } from "../src/lib/imagen";

test("las fotos se reducen conservando la proporción y nunca se agrandan", () => {
  assert.deepEqual(medidas(4000, 3000), { ancho: 2000, alto: 1500 });
  assert.deepEqual(medidas(3000, 4000), { ancho: 1500, alto: 2000 });
  assert.deepEqual(medidas(800, 600), { ancho: 800, alto: 600 });
});
