// Hora local de la institución. Cloudflare Workers siempre trabaja en UTC, así que "hoy" y los períodos
// no pueden depender de la zona horaria del servidor.
const pedida = process.env.NEXT_PUBLIC_ZONA_HORARIA || process.env.TZ || "";
export const ZONA = valida(pedida) ? pedida : "America/Santiago";

function valida(z: string) {
  if (!z) return false;
  try { new Intl.DateTimeFormat("es-CL", { timeZone: z }); return true; } catch { return false; }
}

const formato = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONA, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

export interface PartesFecha { anio: number; mes: number; dia: number; hora: number; minuto: number; segundo: number }

/** Descompone un instante en la hora local de la institución (mes: 1-12). */
export function partesLocales(d: Date = new Date()): PartesFecha {
  const p = Object.fromEntries(formato.formatToParts(d).map((x) => [x.type, Number(x.value)]));
  return { anio: p.year, mes: p.month, dia: p.day, hora: p.hour, minuto: p.minute, segundo: p.second };
}

/** Instante que corresponde a una fecha y hora local de la institución (mes: 1-12; admite desbordes, como el día 32). */
export function instanteLocal(anio: number, mes: number, dia: number, hora = 0, minuto = 0, segundo = 0): Date {
  const buscado = Date.UTC(anio, mes - 1, dia, hora, minuto, segundo);
  const desfase = (t: number) => { const p = partesLocales(new Date(t)); return Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - t; };
  // La segunda pasada corrige los días en que cambia el horario de verano.
  const aprox = buscado - desfase(buscado);
  return new Date(buscado - desfase(aprox));
}

/** Interpreta texto de fecha. Sin zona explícita ("2026-12-23T10:00", como envían los formularios) se entiende hora local. */
export function leerFechaHora(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(s);
  return m ? instanteLocal(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] ?? 0)) : new Date(s);
}
