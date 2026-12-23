import { NextResponse, type NextRequest } from "next/server";
import { generarAlertas } from "@/lib/alertas";
import { tokenValido } from "@/lib/token";

/** Ejecución programada de alertas (cron del servidor): `Authorization: Bearer <CRON_TOKEN>`. */
export async function POST(req: NextRequest) {
  if (!tokenValido(req, process.env.CRON_TOKEN)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    return NextResponse.json(await generarAlertas());
  } catch (e) {
    console.error("[alertas]", e);
    return NextResponse.json({ error: "Error al generar alertas" }, { status: 500 });
  }
}
