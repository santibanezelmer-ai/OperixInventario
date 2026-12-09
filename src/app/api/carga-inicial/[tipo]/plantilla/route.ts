import { NextResponse } from "next/server";
import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { plantilla } from "@/lib/carga-inicial";

type Ctx = { params: Promise<{ tipo: string }> };

export const GET = ruta<Ctx>(async (_req, ctx) => {
  const { tipo } = await ctx.params;
  if (tipo !== "bienes" && tipo !== "existencias") throw new AppError("Tipo de carga no válido", 404);
  await requerirApi(tipo === "bienes" ? "activos.crear" : "bodegas.gestionar");
  const buf = await plantilla(tipo);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="plantilla-carga-${tipo}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
