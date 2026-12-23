import { Prisma, type Tx } from "./db";

/** Ejecuta `fn` por tramos: una consulta por tramo en vez de una por fila (la base puede estar lejos del servidor). */
export async function porLotes<T>(filas: T[], fn: (lote: T[]) => Promise<unknown>, tamano = 500) {
  for (let i = 0; i < filas.length; i += tamano) await fn(filas.slice(i, i + tamano));
}

/** Actualiza la depreciación acumulada de muchos bienes y, si no es null, su valor actualizado. */
export async function actualizarValores(tx: Tx, filas: { id: number; valorActualizado: Prisma.Decimal | null; depreciacionAcumulada: Prisma.Decimal }[]) {
  await porLotes(filas, (l) => tx.$executeRaw`
    UPDATE activos a SET valor_actualizado = COALESCE(v.valor, a.valor_actualizado), depreciacion_acumulada = v.dep, updated_at = now() AT TIME ZONE 'UTC'
    FROM unnest(${l.map((f) => f.id)}::int[], ${l.map((f) => f.valorActualizado?.toFixed() ?? null)}::numeric[], ${l.map((f) => f.depreciacionAcumulada.toFixed())}::numeric[]) AS v(id, valor, dep)
    WHERE a.id = v.id`, 1000);
}

/**
 * Inserta muchas filas con una sola consulta; los nombres en camelCase corresponden a columnas en snake_case.
 * Reemplaza a `createMany` en procesos masivos: Prisma guarda en memoria cada lote completo y no lo libera.
 * `tabla` y las claves de las filas son siempre literales del código, nunca datos del usuario.
 */
export async function insertarLote<R = { id: number }>(tx: Tx, tabla: string, filas: object[], siExiste: "" | "ON CONFLICT DO NOTHING" = ""): Promise<R[]> {
  if (!filas.length) return [];
  const claves = [...new Set(filas.flatMap((f) => Object.entries(f).filter(([, v]) => v !== undefined).map(([k]) => k)))];
  const col = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  if (![tabla, ...claves.map(col)].every((n) => /^[a-z_]+$/.test(n))) throw new Error("Nombre de tabla o columna no válido");
  const cols = Prisma.raw(claves.map((k) => `"${col(k)}"`).join(", "));
  const datos = JSON.stringify(filas.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [col(k), v]))));
  const r = await tx.$queryRaw<Record<string, unknown>[]>`INSERT INTO ${Prisma.raw(tabla)} (${cols})
    SELECT ${cols} FROM jsonb_populate_recordset(null::${Prisma.raw(tabla)}, ${datos}::jsonb) ${Prisma.raw(siExiste)} RETURNING *`;
  return r.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v])) as R);
}
