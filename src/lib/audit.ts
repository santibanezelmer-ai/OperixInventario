import { Prisma } from "@prisma/client";
import type { Tx } from "./db";
import { prisma } from "./db";
import { insertarLote } from "./lotes";
import { infoCliente, type UsuarioSesion } from "./auth";

/** Convierte valores (Decimal, Date, BigInt) a JSON seguro para auditoría. */
function aJson(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
}

export interface RegistroAuditoria { accion: string; entidad: string; entidadId: string | number | null; descripcion: string; antes?: unknown; despues?: unknown }

/** Registra varias operaciones en la auditoría (tabla de sólo inserción). */
export async function auditarLote(db: Tx, usuario: Pick<UsuarioSesion, "id"> | null, registros: RegistroAuditoria[]) {
  let cliente: { ip: string | null; userAgent: string | null } = { ip: null, userAgent: null };
  try {
    cliente = await infoCliente();
  } catch {
    /* fuera de contexto HTTP (scripts) */
  }
  await insertarLote(db, "auditoria", registros.map((r) => ({
      usuarioId: usuario?.id ?? null,
      accion: r.accion,
      entidad: r.entidad,
      entidadId: r.entidadId == null ? null : String(r.entidadId),
      descripcion: r.descripcion.slice(0, 500),
      datosAntes: aJson(r.antes),
      datosDespues: aJson(r.despues),
      ip: cliente.ip,
      userAgent: cliente.userAgent,
  })));
}

/** Registra una operación en la auditoría. */
export const auditar = (
  db: Tx | typeof prisma,
  usuario: Pick<UsuarioSesion, "id"> | null,
  accion: string,
  entidad: string,
  entidadId: string | number | null,
  descripcion: string,
  antes?: unknown,
  despues?: unknown,
) => auditarLote(db, usuario, [{ accion, entidad, entidadId, descripcion, antes, despues }]);
