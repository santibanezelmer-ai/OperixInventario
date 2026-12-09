# syntax=docker/dockerfile:1
# OPERIX Inventario — imagen de producción (Debian, sin servicios externos).

FROM node:22-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates tzdata \
  && apt-get clean && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# --- Dependencias completas (compilación, migraciones y seed) ---
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# --- Compilación ---
FROM deps AS builder
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npx next build

# --- Herramientas: migraciones y seed (servicio "migrate" de docker-compose) ---
FROM builder AS tools
ENV NODE_ENV=production
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed"]

# --- Ejecución (mínima) ---
FROM base AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 operix \
  && useradd --system --uid 1001 --gid operix operix \
  && mkdir -p /var/lib/operix/archivos && chown -R operix:operix /var/lib/operix
COPY --from=builder --chown=operix:operix /app/.next/standalone ./
COPY --from=builder --chown=operix:operix /app/.next/static ./.next/static
COPY --from=builder --chown=operix:operix /app/public ./public
USER operix
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
