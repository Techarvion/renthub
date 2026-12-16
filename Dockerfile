# Rent Hub: production image (Next.js web + API, SQLite on a persistent volume).
# Build: docker build -t rent-hub:1.1.1 .
# Run:   docker run -p 3000:3000 -v renthub-data:/app/data -v renthub-uploads:/app/storage \
#          -e JWT_SECRET=... -e APP_URL=https://your.domain -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... rent-hub:1.1.1

FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 1001 rent \
 && useradd --system --uid 1001 --gid rent --create-home rent

COPY --from=builder --chown=rent:rent /app/package.json /app/package-lock.json ./
COPY --from=builder --chown=rent:rent /app/node_modules ./node_modules
COPY --from=builder --chown=rent:rent /app/.next ./.next
COPY --from=builder --chown=rent:rent /app/public ./public
COPY --from=builder --chown=rent:rent /app/lib ./lib
COPY --from=builder --chown=rent:rent /app/scripts ./scripts
COPY --from=builder --chown=rent:rent /app/app ./app
COPY --from=builder --chown=rent:rent /app/components ./components
COPY --from=builder --chown=rent:rent /app/data ./data
COPY --from=builder --chown=rent:rent /app/next.config.mjs /app/middleware.js /app/jsconfig.json ./
COPY --from=builder --chown=rent:rent /app/tailwind.config.js /app/postcss.config.mjs ./
COPY --chown=rent:rent scripts/docker-entrypoint.sh /usr/local/bin/entrypoint.sh

# The data volume overlays /app/data at runtime, so keep a copy of the demo
# fixtures outside it and never bake a database or signing secret into the image.
RUN mkdir -p /app/seed-fixtures /app/storage/uploads \
 && cp -R /app/data/fixtures/. /app/seed-fixtures/ \
 && rm -f /app/data/secret.key /app/data/app.db /app/data/app.db-wal /app/data/app.db-shm \
 && chown -R rent:rent /app/seed-fixtures /app/storage \
 && chmod +x /usr/local/bin/entrypoint.sh
USER rent
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" || exit 1
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
