import { argon2idAsync } from "@noble/hashes/argon2.js";
import { randomBytes, timingSafeEqual } from "node:crypto";

// Argon2id con los parámetros recomendados por OWASP, en formato PHC estándar. Implementación en JavaScript:
// los módulos nativos no funcionan en Cloudflare Workers. Los hash creados con @node-rs/argon2 siguen siendo válidos.
const ARGON = { m: 19456, t: 2, p: 1 };
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64").replace(/=+$/, "");

export async function hashPassword(plano: string): Promise<string> {
  const sal = randomBytes(16);
  const h = await argon2idAsync(Buffer.from(plano), sal, { ...ARGON, dkLen: 32 });
  return `$argon2id$v=19$m=${ARGON.m},t=${ARGON.t},p=${ARGON.p}$${b64(sal)}$${b64(h)}`;
}

export async function verificarPassword(guardado: string, plano: string): Promise<boolean> {
  const x = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(guardado);
  if (!x) return false;
  const esperado = Buffer.from(x[5], "base64");
  const h = await argon2idAsync(Buffer.from(plano), Buffer.from(x[4], "base64"), { m: +x[1], t: +x[2], p: +x[3], dkLen: esperado.length });
  return timingSafeEqual(h, esperado);
}
