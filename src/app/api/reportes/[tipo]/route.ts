import { NextResponse } from "next/server";
import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { REPORTES } from "@/lib/reportes";
import { aPdf, aXlsx } from "@/lib/exportar";
import { obtenerParametros } from "@/lib/parametros";
import { auditar } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { hoyISO } from "@/lib/format";

type Ctx = { params: Promise<{ tipo: string }> };

/** Genera un informe en Excel (`formato=xlsx`) o PDF (`formato=pdf`). */
export const GET = ruta<Ctx>(async (req, ctx) => {
  const { tipo } = await ctx.params;
  const def = REPORTES[tipo];
  if (!def) throw new AppError("Informe no encontrado", 404);
  const u = await requerirApi(...def.permisos);
  const sp = Object.fromEntries([...req.nextUrl.searchParams.entries()].filter(([, v]) => v !== ""));
  for (const k of ["bodega", "producto", "campana", "proceso", "usuario", "anio", "mes", "centro", "responsable", "cuenta", "clasificacion", "ubicacion"]) {
    if (sp[k] !== undefined && !/^\d{1,10}$/.test(sp[k])) throw new AppError(`Filtro «${k}» inválido`);
  }
  for (const k of ["desde", "hasta"]) {
    if (sp[k] !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(sp[k]) || Number.isNaN(Date.parse(sp[k])))) throw new AppError(`Fecha «${k}» inválida (AAAA-MM-DD)`);
  }
  const formato = sp.formato === "pdf" ? "pdf" : "xlsx";
  const rep = await def.generar(sp, u);
  const par = await obtenerParametros();
  const cab = { institucion: par["institucion.nombre"] ?? "", rut: par["institucion.rut"] ?? "", usuario: u.nombre };
  const buf = formato === "pdf" ? aPdf(rep, cab) : await aXlsx(rep, cab);
  await auditar(prisma, u, "EXPORTAR", "Reporte", tipo, `Informe «${rep.titulo}» exportado a ${formato.toUpperCase()} (${rep.filas.length} filas)`, undefined, sp);
  const nombre = `${tipo}-${hoyISO()}.${formato}`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": formato === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `${formato === "pdf" ? "inline" : "attachment"}; filename="${nombre}"`,
      "Cache-Control": "no-store",
    },
  });
});
