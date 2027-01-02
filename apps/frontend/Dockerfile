# syntax=docker/dockerfile:1.7
# ==============================================================================
# Multi-stage Production Dockerfile — Julie WebShop 2.0 Frontend (Next.js 15.5)
# ==============================================================================

FROM node:22.14.0-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.34.10 --activate

# Copy workspace manifests for layer caching
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/config/package.json ./packages/config/package.json
COPY packages/shared-utils/package.json ./packages/shared-utils/package.json
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json

RUN pnpm install --frozen-lockfile --filter @webshop/frontend...

# Copy workspace source packages & frontend app
COPY packages/config ./packages/config
COPY packages/shared-utils ./packages/shared-utils
COPY packages/contracts ./packages/contracts
COPY apps/frontend ./apps/frontend

ARG BACKEND_INTERNAL_ORIGIN=http://webshop-backend:4000
ARG NEXT_PUBLIC_BASE_PATH=
ARG NEXT_PUBLIC_API_BASE_URL=/api/v1
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT_STANDALONE=true \
    BACKEND_INTERNAL_ORIGIN=${BACKEND_INTERNAL_ORIGIN} \
    NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH} \
    NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}

RUN pnpm --filter @webshop/shared-utils build && \
    pnpm --filter @webshop/contracts build && \
    pnpm --filter @webshop/frontend build

# ------------------------------------------------------------------------------
# Runtime Stage — Minimal Alpine image with non-root user & zero devDependencies
# ------------------------------------------------------------------------------
FROM node:22.14.0-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    NEXT_PUBLIC_BASE_PATH=

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/frontend/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/frontend/.next/static ./apps/frontend/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/frontend/public ./apps/frontend/public

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "const bp=(process.env.NEXT_PUBLIC_BASE_PATH||'').replace(/\/+$/,''); fetch('http://127.0.0.1:3000'+bp+'/about').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/frontend/server.js"]
