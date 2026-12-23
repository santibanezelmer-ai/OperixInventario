import type { R2Bucket } from "@cloudflare/workers-types";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Verdadero cuando el sistema corre en Cloudflare Workers; falso en un servidor propio (Docker, systemd o desarrollo). */
export const EN_WORKERS = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

export interface EntornoWorkers { ARCHIVOS?: R2Bucket; DB?: { connectionString: string } }

/** Contexto de la solicitud actual en Workers. */
export const contextoWorkers = () => getCloudflareContext() as unknown as { env: EntornoWorkers; ctx: object };
