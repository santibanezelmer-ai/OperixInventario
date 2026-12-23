import type { Tx } from "./db";
import { prisma } from "./db";
import { AppError } from "./errors";
import { periodoTexto } from "./format";
import { partesLocales } from "./zona";

/** Impide operar en períodos cerrados (cierre mensual). */
export async function asegurarPeriodoAbierto(db: Tx | typeof prisma, fecha: Date) {
  const anio = fecha.getUTCFullYear();
  const mes = fecha.getUTCMonth() + 1;
  const c = await db.cierreMensual.findUnique({ where: { anio_mes: { anio, mes } } });
  if (c?.estado === "CERRADO")
    throw new AppError(
      `El período ${periodoTexto(anio, mes)} está cerrado. Sólo puede modificarse mediante una reapertura autorizada.`,
      409,
    );
}

/** Fecha "hoy" como DATE (UTC 00:00) según la hora local de la institución. */
export function hoyDate(): Date {
  const p = partesLocales();
  return new Date(Date.UTC(p.anio, p.mes - 1, p.dia));
}

/** Convierte "AAAA-MM-DD" a Date UTC (columnas DATE). */
export function parseFecha(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) throw new AppError(`Fecha inválida: ${s}`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(d.getTime())) throw new AppError(`Fecha inválida: ${s}`);
  return d;
}
