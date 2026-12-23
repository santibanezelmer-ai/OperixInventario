import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // storage.ts usa rutas dinámicas (STORAGE_DIR): se excluyen del trazado los archivos
  // que nunca deben viajar con el build (adjuntos locales, código fuente, repositorio).
  outputFileTracingExcludes: {
    "/**": [".git/**", ".storage/**", ".dev-db/**", "backups/**", "tests/**", "docs/**", "deploy/**", "scripts/**", "*.md", "tsconfig*", "Dockerfile", "docker-compose.yml"],
  },
  serverExternalPackages: ["@prisma/client", ".prisma/client", "pg", "exceljs", "jspdf", "jspdf-autotable", "bwip-js", "qrcode"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
