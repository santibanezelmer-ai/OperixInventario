import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { generarAlertas } from "@/lib/alertas";

/** Ejecución programada de alertas (cron del servidor): `Authorization: Bearer <CRON_TOKEN>`. */
export async function POST(req: NextRequest) {
  const esperado = process.env.CRON_TOKEN ?? "";
  const dado = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const ok = esperado.length >= 24 && dado.length === esperado.length && timingSafeEqual(Buffer.from(dado), Buffer.from(esperado));
  if (!ok) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    return NextResponse.json(await generarAlertas());
  } catch (e) {
    console.error("[alertas]", e);
    return NextResponse.json({ error: "Error al generar alertas" }, { status: 500 });
  }
}
