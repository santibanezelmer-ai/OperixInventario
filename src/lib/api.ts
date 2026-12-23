import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z, ZodError } from "zod";
import { AppError } from "./errors";

/** Protección CSRF: las solicitudes que modifican datos deben originarse en el mismo sitio. */
function verificarOrigen(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin) {
    // Navegadores modernos siempre envían Origin en POST/PUT/DELETE con fetch.
    if (req.headers.get("sec-fetch-site") === "same-origin") return;
    throw new AppError("Solicitud rechazada (origen no verificado)", 403);
  }
  try {
    if (new URL(origin).host !== host) throw new Error();
  } catch {
    throw new AppError("Solicitud rechazada (origen no permitido)", 403);
  }
}

function respuestaError(e: unknown) {
  if (e instanceof AppError) return NextResponse.json({ error: e.message, detalles: e.detalles }, { status: e.status });
  if (e instanceof ZodError) {
    const detalles = e.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message }));
    return NextResponse.json(
      { error: `Datos inválidos: ${detalles.map((d) => `${d.campo || "general"}: ${d.mensaje}`).join("; ")}`, detalles },
      { status: 400 },
    );
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002")
      return NextResponse.json({ error: `Ya existe un registro con el mismo valor (${String((e.meta?.target as string[] | undefined)?.join(", ") ?? "campo único")})` }, { status: 409 });
    if (e.code === "P2003") return NextResponse.json({ error: "El registro está relacionado con otros datos y no puede modificarse así" }, { status: 409 });
    if (e.code === "P2025") return NextResponse.json({ error: "Registro no encontrado" }, { status: 404 });
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2010") {
    // Inserciones por lotes (lib/lotes.ts): mismas respuestas que las de Prisma.
    const c = (e.meta as { driverAdapterError?: { cause?: { originalCode?: string; constraint?: { fields?: string[] } } } })?.driverAdapterError?.cause;
    if (c?.originalCode === "23505") return NextResponse.json({ error: `Ya existe un registro con el mismo valor (${c.constraint?.fields?.join(", ") ?? "campo único"})` }, { status: 409 });
    if (c?.originalCode === "23503") return NextResponse.json({ error: "El registro está relacionado con otros datos y no puede modificarse así" }, { status: 409 });
  }
  if (e instanceof Prisma.PrismaClientValidationError) {
    // Parámetros con tipo o valor no admitido (id no numérico, fecha inválida, enumeración desconocida).
    console.warn("[API] Parámetros inválidos:", e.message.split("\n").slice(-1)[0]);
    return NextResponse.json({ error: "Parámetros de la solicitud inválidos" }, { status: 400 });
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/violates check constraint/i.test(msg)) {
    return NextResponse.json({ error: "La operación viola una regla de integridad de datos (valores fuera de rango o stock insuficiente)" }, { status: 409 });
  }
  console.error("[API] Error no controlado:", e);
  return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<unknown>;

/** Envoltorio estándar de rutas API: CSRF, manejo de errores y serialización JSON. */
export function ruta<C = { params: Promise<Record<string, string>> }>(fn: Handler<C>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      verificarOrigen(req);
      const r = await fn(req, ctx);
      if (r instanceof Response) return r;
      return NextResponse.json(r ?? { ok: true });
    } catch (e) {
      return respuestaError(e);
    }
  };
}

export async function cuerpo<T extends z.ZodTypeAny>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new AppError("Cuerpo de la solicitud inválido");
  }
  return schema.parse(data);
}

export async function idParam(ctx: { params: Promise<Record<string, string>> }, nombre = "id"): Promise<number> {
  const p = await ctx.params;
  const n = Number(p[nombre]);
  if (!Number.isInteger(n) || n <= 0) throw new AppError("Identificador inválido", 400);
  return n;
}

// ----- Esquemas comunes (zod) -----
const vacioANull = (v: unknown) => (v === "" || v === undefined ? null : v);
export const zId = z.coerce.number().int().positive();
export const zIdOpt = z.preprocess(vacioANull, z.coerce.number().int().positive().nullable());
export const zTexto = (max: number, min = 1) => z.string().trim().min(min, "Campo obligatorio").max(max);
export const zTextoOpt = (max: number) => z.preprocess(vacioANull, z.string().trim().max(max).nullable());
export const zFecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)");
export const zFechaOpt = z.preprocess(vacioANull, zFecha.nullable());
export const zMonto = z.coerce.number().min(0, "Debe ser mayor o igual a 0").max(1e15);
export const zCantidad = z.coerce.number().positive("Debe ser mayor a 0").max(1e10);
export const zBool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === 1, z.boolean());
/** Estado "activo/activa": si no se envía, el registro queda activo (los formularios envían false explícito). */
export const zActivo = z.preprocess((v) => v === undefined || v === null || v === true || v === "true" || v === "on" || v === 1, z.boolean());
