// Genera las alertas automáticas (stock crítico, garantías, préstamos atrasados, mantenciones).
// Uso desde el código fuente: `npm run alertas`. En producción se recomienda el endpoint
// POST /api/alertas/ejecutar con el CRON_TOKEN (ver docs/INSTALACION.md).
import { generarAlertas } from "../src/lib/alertas";
import { prisma } from "../src/lib/db";

generarAlertas()
  .then((r) => { console.log(new Date().toISOString(), JSON.stringify(r)); })
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
