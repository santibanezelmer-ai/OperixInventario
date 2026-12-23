import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma, type Tx } from "./db";

// Límites de intentos de ingreso. El bloqueo se aplica al origen (dirección IP y cuenta), no a la cuenta completa:
// de otro modo bastaría conocer un correo para dejar a su dueño sin acceso. Ver docs/SEGURIDAD.md.
const MIN = 60;
export const LIMITES = {
  /** Misma cuenta desde la misma dirección. */
  par: { maximo: 5, segundos: 15 * MIN },
  /** Misma cuenta desde un equipo donde ya ingresó: contador propio, que un tercero no puede agotar. */
  equipo: { maximo: 5, segundos: 15 * MIN },
  /** Cualquier cuenta desde la misma dirección (una red institucional comparte dirección). */
  ip: { maximo: 30, segundos: 15 * MIN },
  /** Misma cuenta desde muchas direcciones; no afecta a los equipos conocidos. */
  cuenta: { maximo: 50, segundos: 60 * MIN },
  /** Contraseña actual al cambiarla, por si alguien toma una sesión abierta. */
  cambio: { maximo: 5, segundos: 15 * MIN },
  /** No bloquea: sobre este total se deja de anotar en la auditoría cada intento con correo no registrado. */
  global: { maximo: 500, segundos: 60 * MIN },
} as const;

type Regla = { clave: string; maximo: number; segundos: number };
type Estado = { clave: string; cuenta: number; vence: Date; bloqueado: boolean };

/** Suma un intento a cada contador, de forma atómica, y devuelve su estado. */
async function consumir(reglas: Regla[]): Promise<Estado[]> {
  return prisma.$queryRaw<Estado[]>`
    INSERT INTO limites_ingreso AS l (clave, cuenta, maximo, vence)
    SELECT t.k, 1, t.m, now() + make_interval(secs => t.s::float8)
    FROM unnest(${reglas.map((r) => r.clave)}::text[], ${reglas.map((r) => r.maximo)}::int[], ${reglas.map((r) => r.segundos)}::int[]) AS t(k, m, s)
    ORDER BY t.k
    ON CONFLICT (clave) DO UPDATE SET
      maximo = excluded.maximo,
      cuenta = CASE WHEN l.vence <= now() THEN 1 ELSE LEAST(l.cuenta + 1, 1000000) END,
      vence = CASE WHEN l.vence <= now() OR l.cuenta + 1 = excluded.maximo THEN excluded.vence ELSE l.vence END
    RETURNING clave, cuenta, vence, cuenta > maximo AS bloqueado`;
}

const huella = (email: string) => createHash("sha256").update(email).digest("hex").slice(0, 32);

/** En IPv6 cada cliente dispone de una red /64 completa: se cuenta la red, no la dirección. */
export function origenDe(ip: string | null): string | null {
  if (!ip) return null;
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  if (!ip.includes(":")) return ip;
  const [izq, der] = ip.toLowerCase().split("%")[0].split("::");
  const a = izq ? izq.split(":") : [];
  const b = der ? der.split(":") : [];
  const grupos = der === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return `${grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export interface Intento {
  bloqueo: { hasta: Date; porDireccion: boolean } | null;
  numero: number;
  maximo: number;
  registrar: boolean;
  /** Contador propio del origen: se borra al ingresar. */
  propio: string;
  /** Contadores compartidos: al ingresar se descuenta sólo este intento. */
  compartidos: string[];
}

/**
 * Cuenta el intento ANTES de verificar la contraseña, para que muchas solicitudes simultáneas no eludan el límite.
 * No consulta si la cuenta existe: el resultado es igual para correos registrados y no registrados.
 */
export async function reservarIntento(email: string, ip: string | null, equipo: string | null): Promise<Intento> {
  const h = huella(email);
  const origen = origenDe(ip);
  const propio = equipo ? `equipo:${h}:${equipo}` : `par:${h}:${origen ?? "-"}`;
  const limite = equipo ? LIMITES.equipo : LIMITES.par;
  const claveIp = `ip:${origen}`;
  const estado = await consumir([{ clave: propio, ...limite }, ...(origen && !equipo ? [{ clave: claveIp, ...LIMITES.ip }] : [])]);
  const base = { numero: estado.find((e) => e.clave === propio)!.cuenta, maximo: limite.maximo, propio };
  const compartidos = origen && !equipo ? [claveIp] : [];
  const lleno = estado.find((e) => e.bloqueado);
  // Un origen ya bloqueado no sigue sumando al contador general de la cuenta.
  if (lleno) return { ...base, compartidos, registrar: false, bloqueo: { hasta: lleno.vence, porDireccion: lleno.clave === claveIp } };

  const claveCuenta = `cuenta:${h}`;
  const general = await consumir([{ clave: "global", ...LIMITES.global }, ...(equipo ? [] : [{ clave: claveCuenta, ...LIMITES.cuenta }])]);
  const cuenta = general.find((e) => e.clave === claveCuenta);
  return {
    ...base,
    compartidos: [...compartidos, "global", ...(equipo ? [] : [claveCuenta])],
    registrar: !general.find((e) => e.clave === "global")!.bloqueado,
    bloqueo: cuenta?.bloqueado ? { hasta: cuenta.vence, porDireccion: false } : null,
  };
}

/** Ingreso correcto: no debe contar como intento fallido. Aprovecha de limpiar contadores vencidos. */
export async function liberarIntento(i: Intento) {
  await prisma.limiteIngreso.deleteMany({ where: { OR: [{ clave: i.propio }, { vence: { lt: new Date() } }] } });
  await prisma.limiteIngreso.updateMany({ where: { clave: { in: i.compartidos }, cuenta: { gt: 0 } }, data: { cuenta: { decrement: 1 } } });
}

/** Límite de intentos al escribir la contraseña actual. Devuelve hasta cuándo está bloqueado, o null. */
export async function reservarCambio(usuarioId: number): Promise<Date | null> {
  const [e] = await consumir([{ clave: `cambio:${usuarioId}`, ...LIMITES.cambio }]);
  return e.bloqueado ? e.vence : null;
}

const delCorreo = (email: string) => {
  const h = huella(email);
  return { OR: [{ clave: { startsWith: `par:${h}:` } }, { clave: { startsWith: `equipo:${h}:` } }, { clave: `cuenta:${h}` }] };
};

/** Quita los bloqueos de una cuenta desde todos los orígenes (administrador). */
export async function desbloquear(db: Tx | typeof prisma, usuario: { id: number; email: string }) {
  await db.limiteIngreso.deleteMany({ where: { OR: [delCorreo(usuario.email), { clave: `cambio:${usuario.id}` }] } });
}

/** Correos con algún origen bloqueado en este momento. */
export async function correosBloqueados(correos: string[]): Promise<Set<string>> {
  const filas = await prisma.$queryRaw<{ h: string }[]>`
    SELECT DISTINCT split_part(clave, ':', 2) AS h FROM limites_ingreso
    WHERE vence > now() AND cuenta >= maximo AND split_part(clave, ':', 1) IN ('par', 'equipo', 'cuenta')`;
  const hs = new Set(filas.map((f) => f.h));
  return new Set(correos.filter((c) => hs.has(huella(c))));
}

// ----- Equipos conocidos -----
// Comprobante que recibe el navegador tras un ingreso correcto. No da acceso: sólo asigna un contador propio.
// Se firma con el hash de la contraseña, así que deja de valer cuando ésta cambia y no requiere otro secreto.
export const DIAS_EQUIPO = 180;
type Cuenta = { id: number; passwordHash: string };
const firma = (u: Cuenta, vence: string, id: string) => createHmac("sha256", u.passwordHash).update(`equipo:${u.id}:${vence}:${id}`).digest("base64url");

export function emitirEquipo(u: Cuenta, ahora = Date.now()): string {
  const vence = String(ahora + DIAS_EQUIPO * 86400_000);
  const id = randomBytes(12).toString("base64url");
  return `${vence}.${id}.${firma(u, vence, id)}`;
}

/** Identificador del equipo si el comprobante es válido para esa cuenta. */
export function leerEquipo(u: Cuenta | null, valor: string | undefined, ahora = Date.now()): string | null {
  const m = /^(\d{13})\.([\w-]{16})\.([\w-]{43})$/.exec(valor ?? "");
  if (!u || !m || Number(m[1]) < ahora) return null;
  return timingSafeEqual(Buffer.from(m[3]), Buffer.from(firma(u, m[1], m[2]))) ? m[2] : null;
}
