# syntax=docker/dockerfile:1.7
# Multi-stage: Node 22 build -> nginx:alpine serving the SPA (BRD §14).
#   docker build -f docker/web.Dockerfile -t ivms-web .

ARG NODE_VERSION=22-alpine
ARG PNPM_VERSION=10.34.10

FROM node:${NODE_VERSION} AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
ENV PNPM_HOME=/pnpm CI=true
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm turbo run build --filter=@ivms/web

FROM nginxinc/nginx-unprivileged:alpine AS web
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
