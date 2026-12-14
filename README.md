# IVMS — Interview Visitor Management System

Monorepo for IVMS, built from the BRD and module specs in [docs/](docs/).

## Stack

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm workspaces + Turborepo |
| Web | React 18, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, TanStack Query, React Router |
| API | Node.js 22, NestJS 11, Prisma, Pino, Swagger |
| Worker | Node.js 22, BullMQ on Redis |
| Data | PostgreSQL 16, Redis 7, MinIO (S3) locally, Mailpit for email |
| Tests | Vitest (all packages), Testing Library (web), Supertest (api) |
| Delivery | Docker, Docker Compose, GitHub Actions |

## Layout

```
apps/
  web/        React SPA (all four roles); shadcn components in src/components/ui
  api/        NestJS REST API under /api/v1, /health and /ready at the root
  worker/     BullMQ consumers (slot timers, sweeper, emails, retention)
packages/
  shared/     Zod schemas, enums, constants shared by web, api and worker
  db/         Prisma schema, migrations, seed and client (used by api, worker, migrate)
docker/       Dockerfiles and nginx config
docs/         BRD, technical plan and per-module requirements
```

## Prerequisites

- Node.js 22 (`.nvmrc`); 22.12 or newer
- pnpm 10 (`corepack enable pnpm`, or the version pinned in `packageManager`)
- Docker Desktop

## Getting started

```bash
cp .env.example .env
pnpm install
```

### Option A: full stack in Docker

```bash
docker compose up --build
```

| Service | URL |
| --- | --- |
| Web (nginx) | http://localhost:8080 |
| API | http://localhost:3000 (Swagger off in this production-mode build) |
| Mailpit | http://localhost:8025 |
| MinIO console | http://localhost:9001 (minioadmin / minioadmin) |

If a port is already taken by another local stack, change the matching `*_HOST_PORT` in `.env` (and `DATABASE_URL`, `REDIS_URL`, `S3_ENDPOINT`, `API_PORT`, `VITE_API_PROXY_TARGET` for host-side dev).

### Option B: apps on the host, infra in Docker (day-to-day development)

```bash
pnpm infra:up       # postgres, redis, minio, mailpit
pnpm db:deploy      # apply migrations
pnpm dev            # web :5173, api :3000 (watch), worker (watch), shared/db (watch)
```

- Web: http://localhost:5173 (proxies `/api`, `/ready` and `/socket.io` to the API)
- Swagger UI: http://localhost:3000/api/docs

## Common scripts (run from the repo root)

| Script | What it does |
| --- | --- |
| `pnpm dev` | Run every app in watch mode |
| `pnpm build` | Build all packages and apps |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Quality gates (also run in CI) |
| `pnpm format` | Prettier write |
| `pnpm db:migrate` | Create and apply a migration after editing `packages/db/prisma/schema.prisma` |
| `pnpm db:deploy` | Apply pending migrations |
| `pnpm db:seed` | Seed local data |
| `pnpm db:studio` | Prisma Studio |

Run a script for one package: `pnpm --filter @ivms/api test`.

## Adding shadcn/ui components

```bash
cd apps/web
pnpm dlx shadcn@latest add dialog table
```

Check the generated files import `cn` from `@/lib/utils`. The CLI has been seen to write `from "cn"` and add an unrelated `cn` npm package; if so, fix the import and `pnpm remove cn`.

## Conventions

- Business endpoints live under `/api/v1`; `/health` and `/ready` sit at the root for load balancers.
- Every API error is RFC 9457 problem details (`application/problem+json`).
- Request and response shapes are Zod schemas in `@ivms/shared`, used by both the web app and the API.
- Configuration comes from environment variables, validated at startup; no secrets in images.
