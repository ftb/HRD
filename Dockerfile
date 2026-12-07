# syntax=docker/dockerfile:1
#
# One image for the app and for the migration job. Build:
#   docker build -t hrd .
# NEXT_PUBLIC_* values are read at build time, not at start: to enable the demo mode in an image,
#   docker build --build-arg NEXT_PUBLIC_DEMO_MODE=true -t hrd-demo .
# (never for a system with real data).
ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
ARG NEXT_PUBLIC_DEMO_MODE=""
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_DEMO_MODE=${NEXT_PUBLIC_DEMO_MODE}
RUN npm run build

FROM node:${NODE_VERSION}-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:${NODE_VERSION}-bookworm-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 AUDIT_ARCHIVE_DIR=/data/audit-archive
WORKDIR /app

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node package.json next.config.ts ./
# The migration job (node scripts/db-migrate.mjs) runs from this same image.
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node src/db/connection-options.mjs ./src/db/connection-options.mjs

# The audit log archive: mount a volume here (shared by all instances).
RUN mkdir -p /data/audit-archive && chown -R node:node /data
VOLUME /data/audit-archive

USER node
EXPOSE 3000
# Liveness only (no database): a database outage must not make the orchestrator restart every instance.
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "node_modules/next/dist/bin/next", "start"]
