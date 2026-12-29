# syntax=docker/dockerfile:1

FROM node:22.24.0-bookworm-slim AS build
WORKDIR /app
ENV npm_config_update_notifier=false \
    NODE_OPTIONS=--max-old-space-size=1024

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm install -g npm@11.20.0 \
    && npm ci --no-audit --no-fund

COPY tsconfig.base.json ./
COPY scripts scripts
COPY packages/shared packages/shared
COPY apps/server apps/server
COPY apps/web apps/web
RUN npm run build

FROM node:22.24.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    PDCA_DATA_DIR=/data/pglite

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm install -g npm@11.20.0 \
    && npm ci --omit=dev --omit=optional --no-audit --no-fund

COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/livez').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# One process serves both the API and the built React app (with SPA history fallback).
CMD ["node", "apps/server/dist/index.js"]
