# 01 Platform and Deployment — Flow

## What this module is

This module is the technical base every other module runs on: a modular monolith in a TypeScript monorepo (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`) over PostgreSQL 16, Redis 7 and S3-compatible object storage, all shipped as Docker images. It owns the container images, the local Docker Compose stack, the dev/staging/production environments, the CI/CD pipeline, observability (logs, tracing, error tracking, health and readiness), the shared API conventions (`/api/v1`, RFC 9457 problem details, 409/422/403 codes, OpenAPI), baseline application security (Helmet, CORS, TLS, encryption at rest, secrets, image scanning) and the non-functional targets in BRD §8. It does not own sign-in, sessions or role checks (see 02-authentication-and-access-control), the slot timers and sweeper logic (see 07-time-slot-engine-and-extensions), Socket.IO events and email content (see 09-notifications-and-real-time) or the retention job (see 11-administration-settings-and-data-retention); it only provides the runtime, queues and monitoring they rely on.

## Actors

- Developer (writes code, runs the local stack, opens pull requests)
- DevOps engineer (pipelines, environments, monitoring, backups)
- Release approver (manual approval of production releases)
- Any staff user: TA, Interviewer, Security, Admin (consumers of performance, availability and accessibility targets)
- CI system: GitHub Actions or the company's CI
- Container registry and managed container service (Azure Container Apps, AWS ECS Fargate or equivalent)
- Managed PostgreSQL (with PITR), managed Redis, object storage (AWS S3 / Azure Blob; MinIO locally)
- Secrets manager (AWS Secrets Manager / Azure Key Vault; Docker secrets locally)
- Observability stack: Pino JSON logs, OpenTelemetry, Sentry, monitoring alerts

## Main flow

From a code change to a healthy production release.

```mermaid
flowchart TD
    A["Developer runs docker compose up (local stack + seed data)"] --> B["Open pull request"]
    B --> C["CI: lint, type-check, unit + API tests, Prisma migration check"]
    C --> D["CI: image build, image scan (Trivy / npm audit), Playwright smoke test"]
    D --> E{"All PR checks pass?"}
    E -->|No| F["Merge blocked; developer fixes"]
    F --> B
    E -->|Yes| G["Merge to main"]
    G --> H["Build web, api, worker images once; push to registry"]
    H --> I["Auto-deploy to Dev with seed data"]
    I --> J{"Dev checks pass?"}
    J -->|No| F
    J -->|Yes| K["Auto-deploy same images to Staging (anonymised test data)"]
    K --> L{"UAT and release checks pass?"}
    L -->|No| F
    L -->|Yes| M["Tag release; manual approval"]
    M --> N["Run migrate job: prisma migrate deploy"]
    N --> O{"Migration succeeded?"}
    O -->|No| P["Stop release; current version keeps serving"]
    O -->|Yes| Q["Rolling deploy: 2+ api, 1-2 worker, 2 web replicas"]
    Q --> R{"New containers pass /health and /ready?"}
    R -->|No| S["Orchestrator restarts or rolls back; old replicas keep serving"]
    R -->|Yes| T["Load balancer routes traffic to new replicas"]
    T --> U["Monitoring: logs, traces, Sentry, health and queue alerts"]
```

## Alternate and exception flows

Runtime request handling inside the `api` container (shared by every module):

```mermaid
flowchart TD
    A["Browser request over TLS 1.2+"] --> B["Load balancer (sticky sessions for WebSocket)"]
    B --> C["api: Helmet headers + CORS allow-list"]
    C --> D{"Origin allowed?"}
    D -->|No| E["Rejected by CORS"]
    D -->|Yes| F{"Within rate limit (auth, QR lookup)?"}
    F -->|No| G["429 problem details"]
    F -->|Yes| H["Auth and role guards (module 02)"]
    H --> I{"Authorised?"}
    I -->|No| J["401 or 403 problem details; attempt logged"]
    I -->|Yes| K["Zod validation of input"]
    K --> L{"Input valid?"}
    L -->|No| M["422 problem details"]
    L -->|Yes| N["Domain service via Prisma (parameterised)"]
    N --> O{"Allowed state transition?"}
    O -->|No| P["409 problem details"]
    O -->|Yes| Q["2xx response; JSON log line with trace id"]
```

Operational exceptions:

1. A container fails `/health`: the orchestrator restarts it and a monitoring alert fires (DEP-03, DEP-08).
2. `/ready` fails because PostgreSQL or Redis is unreachable: the load balancer stops routing to that replica until it recovers.
3. One API container is lost: the other replica(s) keep serving; Socket.IO clients reconnect through the Redis adapter; no alerts are lost (NFR-05).
4. Redis restarts: BullMQ jobs resume from persistence and the one-minute sweeper (module 07) raises any missed expiry; a monitoring alert fires if the sweeper finds missed expiries (DEP-08, UAT-13).
5. The expiry queue backs up: monitoring alerts DevOps (DEP-08).
6. A database failure or data loss: restore from daily snapshot plus point-in-time recovery within RPO 15 min / RTO 4 h (NFR-06, DEP-07).
7. An unhandled error: the API returns a 500 problem details body without internals, and the error is sent to Sentry with its trace id.

## State transitions touched

None. This module moves no visit or slot status; it provides the 409 convention that other modules use when a transition is not allowed.

## Dependencies

- Used by every module (02–12): runtime, monorepo layout, shared Zod schemas in `packages/shared`, generated API client (orval from OpenAPI), error format, logging, tracing, rate-limit middleware, health checks.
- 02-authentication-and-access-control: plugs its auth and role guards into the request pipeline; uses the rate limiter for `/auth/*`.
- 07-time-slot-engine-and-extensions: relies on the separate `worker` container, BullMQ on Redis and the monitoring alerts for expiry queue lag and sweeper findings.
- 09-notifications-and-real-time: relies on the Socket.IO Redis adapter across API replicas and sticky sessions; Mailpit locally, SMTP / SES elsewhere.
- 11-administration-settings-and-data-retention: relies on the worker for the retention job and on the seed data path.
- Owns: Dockerfiles and images (`web`, `api`, `worker`, `migrate`), `docker-compose` stack (`postgres`, `redis`, `minio`, `mailpit`), CI/CD pipelines, environment configuration, migration runner, `GET /health` and `GET /ready`, the `/api/v1` prefix, RFC 9457 error mapping, OpenAPI spec generation, backup and restore runbooks, monitoring alert rules.
- Owns no business tables; runs Prisma migrations for all of them (including the `btree_gist` extension).

## BRD references

§9, §11 (conventions, `/health`, `/ready`), §14 DEP-01, DEP-02, DEP-03, DEP-04, DEP-05, DEP-06, DEP-07, DEP-08, NFR-01, NFR-02, NFR-04, NFR-05, NFR-06, NFR-07, NFR-08, NFR-11, NFR-12, NFR-13, NFR-14, NFR-15, NFR-16, SPA-06, SPA-11, SPA-12, SPA-13, UAT-21, UAT-13 (NFR-05 part), UAT-18 (NFR-01 part), §15 constraints and dependencies

## Open questions

1. **Priority of NFR, DEP and SPA items.** The BRD gives MoSCoW only for functional requirements. §16 makes NFR targets and the pen test acceptance conditions, so these docs treat all in-scope NFR, DEP and SPA items as Must. Confirm.
2. **Worker image.** §9 says "one image each for web, API and worker" and lists `apps/worker`; §14 says the worker is "same codebase as `api`, worker entrypoint". The technical plan lists only `apps/web`, `apps/api`, `packages/shared`. Is the worker a separate image or the API image with a different entrypoint?
3. **Health endpoint paths.** §11 lists `/health` and `/ready` in the API table. Are they under `/api/v1` or at the root (preferred for load balancers)? The worker has no HTTP API; does it expose its own `/health` and `/ready` on a small internal port (needed for DEP-03 and NFR-14)?
4. **Problem-details extensions.** RFC 9457 fields `type`, `title`, `status`, `detail` are required; the BRD does not define extensions (field-level errors for 422, trace id, error code catalogue). Agree a shared shape in `packages/shared`.
5. **Rate-limit values.** SPA-11 requires rate limits on auth and QR lookup but gives no thresholds or window.
6. **Image scan threshold.** DEP-02 and SPA-13 require scanning but do not say which severity fails the build (suggest High/Critical, matching the pen-test bar in NFR-08).
7. **Availability measurement.** NFR-04 (99.5% during 08:00–22:00 local, 7 days) needs an agreed probe and reporting tool.
8. **Plan vs BRD differences (BRD followed here).** The plan builds images only on merge and deploys merges straight to staging; BRD DEP-02 builds and scans images on every PR and §14 deploys to Dev first, then Staging. The plan names MUI as the UI kit; BRD §9 fixes shadcn/ui.
