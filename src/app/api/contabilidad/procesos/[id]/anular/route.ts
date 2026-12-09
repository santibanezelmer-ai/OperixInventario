import { ruta, idParam } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { anularProceso } from "@/lib/contabilidad";

export const POST = ruta(async (_req, ctx) => {
  const u = await requerirApi("contabilidad.procesar");
  await anularProceso(await idParam(ctx), u);
  return { mensaje: "Proceso anulado y valores revertidos" };
});
