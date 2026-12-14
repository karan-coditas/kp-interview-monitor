# syntax=docker/dockerfile:1.7
# Builds the Node runtime images from the monorepo root:
#   docker build -f docker/node.Dockerfile --target api    -t ivms-api .
#   docker build -f docker/node.Dockerfile --target worker -t ivms-worker .
# The api image doubles as the `migrate` job (prisma migrate deploy).

ARG NODE_VERSION=22-alpine
ARG PNPM_VERSION=10.34.10

# ---------- base: pnpm + OS deps ----------
FROM node:${NODE_VERSION} AS base
ARG PNPM_VERSION
RUN apk add --no-cache openssl libc6-compat \
 && npm install -g pnpm@${PNPM_VERSION}
ENV PNPM_HOME=/pnpm CI=true
WORKDIR /repo

# ---------- build: install full workspace and build everything ----------
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm turbo run build --filter=@ivms/api --filter=@ivms/worker
# Self-contained production folders (workspace deps copied in, dev deps dropped)
RUN pnpm --filter=@ivms/api deploy --legacy --prod /out/api \
 && pnpm --filter=@ivms/worker deploy --legacy --prod /out/worker
# Regenerate the Prisma client inside each deployed tree
RUN for app in api worker; do node /out/$app/node_modules/@ivms/db/scripts/prisma.cjs generate || exit 1; done

# ---------- api (also used by migrate) ----------
FROM node:${NODE_VERSION} AS api
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]

# ---------- worker ----------
FROM node:${NODE_VERSION} AS worker
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/worker ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]
