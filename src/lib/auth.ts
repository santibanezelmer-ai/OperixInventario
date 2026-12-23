import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import { prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { DIAS_EQUIPO, emitirEquipo, leerEquipo } from "./limites";
import { EN_WORKERS } from "./plataforma";
import type { Permiso } from "./permisos";

export const COOKIE_SESION = "operix_session";
const HORAS = Number(process.env.SESSION_HOURS || 8);
const COOKIE_EQUIPO = "operix_equipo";

export { hashPassword, verificarPassword, HASH_FICTICIO } from "./clave";

export function validarFortaleza(clave: string): string | null {
  if (clave.length < 10) return "La contraseña debe tener al menos 10 caracteres";
  if (!/[a-z]/.test(clave) || !/[A-Z]/.test(clave) || !/\d/.test(clave))
    return "La contraseña debe combinar mayúsculas, minúsculas y números";
  return null;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export interface UsuarioSesion {
  id: number;
  nombre: string;
  email: string;
  rolCodigo: string;
  rolNombre: string;
  permisos: string[];
  /** null = acceso global a todos los centros de costo */
  centros: number[] | null;
  debeCambiarClave: boolean;
}

export async function infoCliente() {
  const h = await headers();
  // En Cloudflare el cliente puede falsear x-forwarded-for; cf-connecting-ip lo fija la red. Con nginx es al revés.
  if (EN_WORKERS) return { ip: h.get("cf-connecting-ip")?.slice(0, 64) || null, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
  return {
    ip: (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "").trim().slice(0, 64) || null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  };
}

const cookieSegura = () => process.env.APP_ENV === "production" || process.env.COOKIE_SECURE === "true";

/** Crea una sesión nueva. Con `db` puede formar parte de una transacción. */
export async function crearSesion(usuarioId: number, db: Tx | typeof prisma = prisma) {
  const token = randomBytes(32).toString("base64url");
  const { ip, userAgent } = await infoCliente();
  await db.sesion.create({
    data: { id: sha256(token), usuarioId, expiraEn: new Date(Date.now() + HORAS * 3600_000), ip, userAgent },
  });
  const jar = await cookies();
  jar.set(COOKIE_SESION, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSegura(),
    path: "/",
    // Cookie de sesión del navegador (se elimina al cerrarlo); la expiración real se controla en BD.
  });
}

/** Marca este navegador como equipo conocido de la cuenta (ver limites.ts). */
export async function recordarEquipo(u: { id: number; passwordHash: string }) {
  (await cookies()).set(COOKIE_EQUIPO, emitirEquipo(u), { httpOnly: true, sameSite: "lax", secure: cookieSegura(), path: "/api/auth", maxAge: DIAS_EQUIPO * 86400 });
}
export const equipoConocido = async (u: { id: number; passwordHash: string } | null) => leerEquipo(u, (await cookies()).get(COOKIE_EQUIPO)?.value);

export async function cerrarSesion() {
  const jar = await cookies();
  const token = jar.get(COOKIE_SESION)?.value;
  if (token) await prisma.sesion.deleteMany({ where: { id: sha256(token) } });
  jar.delete(COOKIE_SESION);
}

/** Obtiene el usuario autenticado (memoizado por solicitud). */
export const getUsuario = cache(async (): Promise<UsuarioSesion | null> => {
  const jar = await cookies();
  const token = jar.get(COOKIE_SESION)?.value;
  if (!token) return null;
  const id = sha256(token);
  // Una sola consulta: se ejecuta en cada página y la base puede estar lejos del servidor.
  const [s] = await prisma.$queryRaw<{ vigente: boolean; por_renovar: boolean; id: number; nombre: string; email: string; rol_codigo: string; rol_nombre: string; cambiar: boolean; permisos: string[]; centros: number[] }[]>`
    SELECT (s.expira_en > (now() AT TIME ZONE 'UTC') AND u.activo) AS vigente,
           s.expira_en < (now() AT TIME ZONE 'UTC') + make_interval(mins => ${Math.round(HORAS * 30)}::int) AS por_renovar,
           u.id, u.nombre, u.email, r.codigo AS rol_codigo, r.nombre AS rol_nombre, u.debe_cambiar_clave AS cambiar,
           ARRAY(SELECT p.codigo::text FROM roles_permisos rp JOIN permisos p ON p.id = rp.permiso_id WHERE rp.rol_id = u.rol_id) AS permisos,
           ARRAY(SELECT c.centro_costo_id FROM usuarios_centros_costo c WHERE c.usuario_id = u.id) AS centros
    FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id JOIN roles r ON r.id = u.rol_id WHERE s.id = ${id}`;
  if (!s?.vigente) {
    if (s) await prisma.sesion.delete({ where: { id } }).catch(() => {});
    return null;
  }
  // Expiración deslizante: renueva si queda menos de la mitad del tiempo.
  if (s.por_renovar) {
    await prisma.sesion.update({ where: { id }, data: { expiraEn: new Date(Date.now() + HORAS * 3600_000) } });
  }
  return {
    id: s.id,
    nombre: s.nombre,
    email: s.email,
    rolCodigo: s.rol_codigo,
    rolNombre: s.rol_nombre,
    permisos: s.permisos,
    centros: s.permisos.includes("acceso.global") ? null : s.centros,
    debeCambiarClave: s.cambiar,
  };
});

export const tiene = (u: UsuarioSesion | null, p: Permiso) => !!u && u.permisos.includes(p);
export const tieneAlguno = (u: UsuarioSesion | null, ps: Permiso[]) => ps.some((p) => tiene(u, p));

/** Para páginas (Server Components): redirige si no hay sesión o permiso. */
export async function requerirPagina(...permisos: Permiso[]): Promise<UsuarioSesion> {
  const u = await getUsuario();
  if (!u) redirect("/login");
  if (u.debeCambiarClave) redirect("/cambiar-clave");
  if (permisos.length && !tieneAlguno(u, permisos)) redirect("/sin-acceso");
  return u;
}

/** Para la API: lanza 401/403 (validación de permisos en backend). */
export async function requerirApi(...permisos: Permiso[]): Promise<UsuarioSesion> {
  const u = await getUsuario();
  if (!u) throw new AppError("Sesión no válida o expirada", 401);
  // La contraseña temporal sólo permite cambiarla (/api/auth/clave no usa requerirApi).
  if (u.debeCambiarClave) throw new AppError("Debe cambiar su contraseña temporal antes de continuar", 403);
  if (permisos.length && !tieneAlguno(u, permisos)) throw new AppError("No tiene permisos para realizar esta acción", 403);
  return u;
}

/**
 * Notificaciones sin leer del usuario actual, en una sola consulta. La usa el sondeo del navegador: valida la sesión
 * igual que requerirApi, pero no la renueva, para que una pestaña abierta no la mantenga viva indefinidamente.
 */
export async function contarNoLeidas(): Promise<number> {
  const token = (await cookies()).get(COOKIE_SESION)?.value;
  const [s] = token
    ? await prisma.$queryRaw<{ vigente: boolean; cambiar: boolean; no_leidas: number }[]>`
        SELECT (s.expira_en > (now() AT TIME ZONE 'UTC') AND u.activo) AS vigente, u.debe_cambiar_clave AS cambiar,
               (SELECT count(*)::int FROM notificaciones n WHERE n.usuario_id = u.id AND NOT n.leida) AS no_leidas
        FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.id = ${sha256(token)}`
    : [];
  if (!s?.vigente) throw new AppError("Sesión no válida o expirada", 401);
  if (s.cambiar) throw new AppError("Debe cambiar su contraseña temporal antes de continuar", 403);
  return s.no_leidas;
}

/** Verifica que el usuario tenga acceso al centro de costo indicado. */
export function verificarCentro(u: UsuarioSesion, centroCostoId: number | null | undefined) {
  if (u.centros === null || centroCostoId == null) return;
  if (!u.centros.includes(centroCostoId)) throw new AppError("No tiene acceso a este centro de costo", 403);
}

/** Para páginas: redirige a "sin acceso" si el centro no está permitido. */
export function verificarCentroPagina(u: UsuarioSesion, centroCostoId: number | null | undefined) {
  if (u.centros === null || centroCostoId == null) return;
  if (!u.centros.includes(centroCostoId)) redirect("/sin-acceso");
}

/** Filtro Prisma por centros de costo permitidos. */
export function filtroCentros(u: UsuarioSesion, campo = "centroCostoId"): Record<string, unknown> {
  return u.centros === null ? {} : { [campo]: { in: u.centros } };
}
