import type { DurableObjectNamespace } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Verdadero cuando el sistema corre en Cloudflare Workers; falso en un servidor propio (Docker, systemd o desarrollo). */
export const EN_WORKERS = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

export interface EntornoWorkers { ADJUNTOS?: DurableObjectNamespace; DB?: { connectionString: string } }

/** Entorno y contexto en Workers. El contexto es el del objeto Servidor (cloudflare/worker.ts): el mismo para todas sus solicitudes. */
export const contextoWorkers = () => getCloudflareContext() as unknown as { env: EntornoWorkers; ctx: object };
