# syntax=docker/dockerfile:1.7
# ==============================================================================
# Multi-stage Production Dockerfile — Julie WebShop 2.0 Backend (NestJS 11)
# Includes Prisma Client, Sharp (libvips), Argon2id, Garage bootstrapper, & Seed
# ==============================================================================

FROM node:22.14.0-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends openssl ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    corepack enable && \
    corepack prepare pnpm@10.34.10 --activate

# Copy workspace manifests for optimal Docker layer caching
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/config/package.json ./packages/config/package.json
COPY packages/shared-utils/package.json ./packages/shared-utils/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/backend/package.json ./apps/backend/package.json

RUN pnpm install --frozen-lockfile --filter @webshop/backend...

# Copy source packages, backend source, migration script, and Garage bootstrapper
COPY packages/config ./packages/config
COPY packages/shared-utils ./packages/shared-utils
COPY packages/contracts ./packages/contracts
COPY apps/backend ./apps/backend
COPY scripts/migration ./scripts/migration
COPY scripts/backup/s3-archive-helper.mjs ./scripts/backup/s3-archive-helper.mjs
COPY infrastructure/garage/bootstrap-garage.mjs ./infrastructure/garage/bootstrap-garage.mjs

RUN cp /app/scripts/migration/migrate-mysql-to-postgres.ts /app/apps/backend/prisma/migrate-legacy.ts && \
    pnpm --filter @webshop/shared-utils build && \
    pnpm --filter @webshop/contracts build && \
    pnpm --filter @webshop/backend prisma:generate && \
    pnpm --filter @webshop/backend build && \
    pnpm --filter @webshop/backend exec tsc prisma/seed.ts \
      --module nodenext --target ES2022 --moduleResolution nodenext --esModuleInterop --skipLibCheck \
      --outDir dist && \
    pnpm --filter @webshop/backend exec tsc prisma/migrate-legacy.ts \
      --module nodenext --target ES2022 --moduleResolution nodenext --esModuleInterop --skipLibCheck \
      --outDir dist && \
    rm -f /app/apps/backend/prisma/migrate-legacy.ts

# Deploy production-only dependencies into /prod/backend (strips Jest, Supertest, TS compiler, etc.)
RUN pnpm --filter @webshop/backend --prod --legacy deploy /prod/backend && \
    cp -R /app/apps/backend/dist /prod/backend/dist && \
    cp -R /app/apps/backend/prisma /prod/backend/prisma && \
    cp /app/infrastructure/garage/bootstrap-garage.mjs /prod/backend/bootstrap-garage.mjs && \
    cp /app/scripts/backup/s3-archive-helper.mjs /prod/backend/s3-archive-helper.mjs && \
    cp /app/apps/backend/docker-entrypoint.sh /prod/backend/docker-entrypoint.sh && \
    sed -i 's/\r$//' /prod/backend/docker-entrypoint.sh && \
    chmod +x /prod/backend/docker-entrypoint.sh && \
    cd /prod/backend && \
    node node_modules/prisma/build/index.js generate --schema=./prisma/schema.prisma

# ------------------------------------------------------------------------------
# Runtime Stage — Minimal Debian Bookworm Slim with non-root `node` user
# ------------------------------------------------------------------------------
FROM node:22.14.0-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends openssl ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /app/logs && \
    chown -R node:node /app

ENV NODE_ENV=production \
    BACKEND_PORT=4000

COPY --from=builder --chown=node:node /prod/backend /app

USER node
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
