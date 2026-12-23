import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Todas las páginas requieren sesión y se generan en cada visita: no se usa caché incremental.
export default defineCloudflareConfig();
