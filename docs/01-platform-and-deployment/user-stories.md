# 01 Platform and Deployment — User Stories

Technical stories for the shared platform; NFR, DEP and SPA items carry no MoSCoW in the BRD, so they are marked Must because §16 makes them acceptance conditions (see Open questions in flow-diagram.md).

### US-01-01 Modular monolith in one monorepo
**As a** developer, **I want** one TypeScript monorepo with `apps/web`, `apps/api`, `apps/worker` and `packages/shared`, built as NestJS modules over PostgreSQL and Redis, **so that** front end and back end share types and validation and the team runs one simple system instead of microservices.
**Priority:** Must
**BRD refs:** §9, NFR-07, NFR-15, §15 constraints
**Acceptance criteria:**
- Given the repo, when it is cloned, then it contains `apps/web` (React 18 + Vite + shadcn/ui), `apps/api` (NestJS 11, Node.js 22 LTS), `apps/worker` (BullMQ) and `packages/shared` (Zod schemas, enums, DTOs), managed by pnpm workspaces and Turborepo.
- Given any package, when it is type-checked, then TypeScript strict mode is on and there are no errors.
- Given a Zod schema in `packages/shared`, when it is used by a React Hook Form and by the matching API endpoint, then the same schema validates both.
- Given the NestJS Swagger output, when the web client is generated with orval, then the client types match the API and a drift fails the build.
- Given the API and worker, when they run, then they hold no in-process session or job state, so more replicas can be added without code changes (supports 5 offices and 500 visits a day).

### US-01-02 One-command local stack
**As a** developer, **I want** `docker compose up` to start the full stack with seed data, **so that** I can run and test the app on my machine without manual setup.
**Priority:** Must
**BRD refs:** DEP-01, UAT-21, §14 containers
**Acceptance criteria:**
- Given a fresh clone and Docker installed, when I run `docker compose up`, then `web` (port 5173 Vite dev or 8080), `api` (port 3000), `worker`, `migrate`, `postgres:16`, `redis:7`, `minio` and `mailpit` (UI on 8025) start in under 5 minutes.
- Given the stack has started, when `migrate` finishes, then the schema is at the latest migration and seed data exists (one location, 5 cabins, users for each role, a default feedback template).
- Given the local stack, when the app sends an email, then it appears in Mailpit and no real email leaves the machine.
- Given the local stack, when a photo is uploaded, then it is stored in MinIO through a pre-signed URL.

### US-01-03 Hardened images with runtime configuration
**As a** DevOps engineer, **I want** one minimal, non-root image per runtime component, configured only by environment variables and runtime secrets, **so that** the same image runs safely in every environment and no secret ever sits in an image or the repo.
**Priority:** Must
**BRD refs:** NFR-16, DEP-04, SPA-12, SPA-13, §14 containers
**Acceptance criteria:**
- Given the `web` image, when it is built, then it is a multi-stage build (Node 22 build, then nginx:alpine) that serves the React build with SPA routing and security headers.
- Given the `api`, `worker` and `migrate` images, when they run, then they use a Node 22 alpine base and run as a non-root user.
- Given any image, when its layers and environment are inspected, then they contain no secrets; secrets are injected at runtime from AWS Secrets Manager / Azure Key Vault (Docker secrets locally).
- Given the same image, when it is started with dev, staging or production environment variables, then it connects to that environment's database, Redis, storage and email without a rebuild (12-factor).

### US-01-04 Pull request quality gates
**As a** developer, **I want** every pull request checked automatically, **so that** broken, untyped, untested or vulnerable code cannot reach `main`.
**Priority:** Must
**BRD refs:** DEP-02, NFR-15, SPA-13
**Acceptance criteria:**
- Given a pull request, when CI runs, then it runs lint, type-check, unit tests, API tests (Supertest with Testcontainers for real Postgres and Redis), a Prisma migration check, image build, image scan (npm audit / Trivy) and a Playwright smoke test.
- Given any of these steps fails, when the author tries to merge, then the merge is blocked.
- Given the visit state machine and slot engine code, when coverage is measured, then unit-test coverage is at least 80% or the build fails.
- Given a schema change without a matching migration, when the migration check runs, then it fails.

### US-01-05 Build once, promote through environments
**As a** DevOps engineer, **I want** images built once and promoted unchanged from Dev to Staging to Production with zero-downtime rolling deploys, **so that** what was tested is exactly what goes live and users are not interrupted.
**Priority:** Must
**BRD refs:** NFR-16, DEP-05, DEP-06, §14 environments
**Acceptance criteria:**
- Given a merge to `main`, when the pipeline runs, then it builds and pushes the images once and deploys them to Dev automatically; Staging is deployed automatically after Dev passes.
- Given a release candidate in Staging, when it is promoted, then Production gets the same image digests only through a tagged release and a manual approval.
- Given a production release, when it deploys, then the `migrate` job runs `prisma migrate deploy` before new API containers start, and migrations stay backward compatible with the previous release.
- Given a rolling deploy, when traffic is running, then no request fails because of the deploy (zero downtime).
- Given hosting, when environments are provisioned, then they run on a managed container service (Azure Container Apps, AWS ECS Fargate or equivalent), not Kubernetes.

### US-01-06 Health and readiness checks
**As a** DevOps engineer, **I want** every container to expose liveness and readiness, **so that** the orchestrator restarts broken containers and the load balancer only routes to ready ones.
**Priority:** Must
**BRD refs:** DEP-03, NFR-14, §11 `/health` and `/ready`
**Acceptance criteria:**
- Given a running process, when `GET /health` is called, then it returns 200 while the process is alive.
- Given the API, when `GET /ready` is called and PostgreSQL, Redis or required dependencies are unreachable, then it returns 503; when all are reachable it returns 200.
- Given the worker, when its health check runs, then it reports whether it is connected to Redis and PostgreSQL and processing jobs.
- Given a container failing its health check, when the orchestrator detects it, then the container is restarted automatically.

### US-01-07 Observability and operational alerts
**As a** DevOps engineer, **I want** structured logs, request tracing, error tracking and alerts on the critical queues, **so that** I can trace any alert end to end and know at once when expiry alerts are at risk.
**Priority:** Must
**BRD refs:** NFR-14, DEP-08, R-01
**Acceptance criteria:**
- Given any API or worker activity, when it is logged, then the log line is JSON (Pino) and carries a trace id; no full ID numbers, tokens or photo URLs appear in logs.
- Given a request that enqueues a job, when the job runs in the worker, then the OpenTelemetry trace links the API span and the worker span.
- Given an unhandled error in the web app, API or worker, when it occurs, then it is reported to Sentry with the trace id.
- Given the expiry queue backs up, the sweeper finds a missed expiry, or any health check fails, when this happens, then a monitoring alert is sent to DevOps.

### US-01-08 Consistent API conventions
**As a** developer, **I want** every endpoint under `/api/v1` with one error format and fixed status codes, **so that** the front end and tests handle all modules the same way.
**Priority:** Must
**BRD refs:** §11 conventions
**Acceptance criteria:**
- Given any business endpoint, when it is called, then its path starts with `/api/v1`, and each state change is its own action endpoint (for example `POST /visits/:id/arrive`), not a generic PATCH.
- Given any error, when the API responds, then the body is RFC 9457 problem details (`type`, `title`, `status`, `detail`) with content type `application/problem+json`.
- Given an invalid state transition, when it is requested, then the API returns 409; given invalid input, it returns 422; given a permission failure, it returns 403.
- Given the API, when it is built, then an OpenAPI 3 spec is published from @nestjs/swagger and is the source for the generated web client.

### US-01-09 Baseline application security
**As a** DevOps engineer, **I want** standard security controls applied once for the whole app, **so that** IVMS meets OWASP Top 10 and ASVS Level 2 and passes the external pen test.
**Priority:** Must
**BRD refs:** NFR-08, SPA-06, SPA-11, SPA-13
**Acceptance criteria:**
- Given any connection, when a client or service connects, then TLS 1.2 or higher is required.
- Given PostgreSQL, its backups and object storage, when they are provisioned, then encryption at rest is on.
- Given any API response, when it is sent, then Helmet security headers are set; a request from an origin not on the CORS allow-list is rejected.
- Given the rate-limit middleware, when auth or QR-lookup endpoints are called above the configured limit, then the API returns 429 problem details.
- Given go-live, when the external pen test is complete, then there are no open High or Critical findings.

### US-01-10 Availability and horizontal scale
**As a** Security user, **I want** the system to keep running when one container or Redis fails, **so that** I never miss an overtime alert during office hours.
**Priority:** Must
**BRD refs:** NFR-04, NFR-05, NFR-07, UAT-13
**Acceptance criteria:**
- Given production, when it runs, then there are at least 2 API replicas behind the load balancer with sticky sessions for WebSocket, and the worker runs as a separate container.
- Given one API container is stopped, when users keep working, then requests are served by the other replica, sockets reconnect and no alert is lost.
- Given Redis is restarted while a slot is running, when the slot end time passes, then the expiry is still raised within 60 seconds of end time (sweeper in module 07).
- Given a calendar month, when availability is measured for 08:00–22:00 local time, 7 days, then it is at least 99.5%.

### US-01-11 Backup and recovery
**As a** DevOps engineer, **I want** daily snapshots, point-in-time recovery and photo-bucket versioning with a rehearsed restore, **so that** we lose at most 15 minutes of data and recover within 4 hours.
**Priority:** Must
**BRD refs:** NFR-06, DEP-07
**Acceptance criteria:**
- Given managed PostgreSQL, when it is configured, then daily snapshots and point-in-time recovery are enabled.
- Given the photo bucket, when it is configured, then object versioning is enabled.
- Given a restore rehearsal before go-live, when the database is restored to a chosen point in time, then data loss is no more than 15 minutes (RPO) and the service is back within 4 hours (RTO).

### US-01-12 Fast, accessible, responsive UI on supported browsers
**As a** staff user (TA, Interviewer, Security, Admin), **I want** screens that load fast, respond fast and work with keyboard, screen reader, tablet and my browser, **so that** I can do my job without delays or barriers.
**Priority:** Must
**BRD refs:** NFR-01, NFR-02, NFR-11, NFR-12, NFR-13, UAT-18
**Acceptance criteria:**
- Given 50 concurrent users, when load is applied, then 95% of API reads respond in under 300 ms and 95% of writes in under 500 ms.
- Given the office network, when any page loads, then first contentful paint is under 2 seconds.
- Given any staff screen, when it is audited, then it meets WCAG 2.1 AA.
- Given desktop (≥1280 px) and tablet (≥768 px) widths, when screens are opened, then the layout works; interviewer screens also work on mobile.
- Given the latest two versions of Chrome, Edge, Firefox and Safari, when the Playwright suite runs, then it passes on each.
