import { Prisma } from "@prisma/client";
import type { Tx } from "./db";
import { prisma } from "./db";
import { infoCliente, type UsuarioSesion } from "./auth";

/** Convierte valores (Decimal, Date, BigInt) a JSON seguro para auditoría. */
function aJson(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
}

/** Registra una operación en la auditoría (tabla de sólo inserción). */
export async function auditar(
  db: Tx | typeof prisma,
  usuario: Pick<UsuarioSesion, "id"> | null,
  accion: string,
  entidad: string,
  entidadId: string | number | null,
  descripcion: string,
  antes?: unknown,
  despues?: unknown,
) {
  let cliente: { ip: string | null; userAgent: string | null } = { ip: null, userAgent: null };
  try {
    cliente = await infoCliente();
  } catch {
    /* fuera de contexto HTTP (scripts) */
  }
  await db.auditoria.create({
    data: {
      usuarioId: usuario?.id ?? null,
      accion,
      entidad,
      entidadId: entidadId == null ? null : String(entidadId),
      descripcion: descripcion.slice(0, 500),
      datosAntes: aJson(antes),
      datosDespues: aJson(despues),
      ip: cliente.ip,
      userAgent: cliente.userAgent,
    },
  });
}
