import { timingSafeEqual } from "node:crypto";

/** Compara `Authorization: Bearer …` con un secreto del servidor. Sin secreto, o si es corto, siempre rechaza. */
export function tokenValido(req: Request, esperado = "") {
  const dado = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const bueno = Buffer.from(esperado);
  return bueno.length >= 24 && dado.length === bueno.length && timingSafeEqual(dado, bueno);
}
