// Punto de entrada en Cloudflare Workers: la aplicación Next.js más la generación programada de alertas.
// @ts-ignore  Lo genera "opennextjs-cloudflare build".
import app from "../.open-next/worker.js";

interface Entorno { CRON_TOKEN?: string; APP_URL?: string }

export default {
  fetch: app.fetch,
  async scheduled(_evento: unknown, env: Entorno, ctx: unknown) {
    const url = new URL("/api/alertas/ejecutar", env.APP_URL || "https://localhost");
    const r: Response = await app.fetch(new Request(url, { method: "POST", headers: { authorization: `Bearer ${env.CRON_TOKEN ?? ""}` } }), env, ctx);
    if (!r.ok) throw new Error(`Las alertas programadas respondieron ${r.status}`);
  },
};
