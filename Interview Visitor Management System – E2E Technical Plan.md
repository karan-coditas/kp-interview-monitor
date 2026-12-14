# Interview Visitor Management System – E2E Technical Plan

Dec 8, 2026 · @Karan

## Overview

The app tracks every interview visitor from TA scheduling, through security verification, a timed interview slot, extension or check-out, to feedback, with a live admin dashboard over all of it. Recommended stack: React + TypeScript on the front end, Node.js (NestJS) + PostgreSQL on the back end, Redis + BullMQ for slot timers, and Socket.IO for live updates.

The core design idea is that a **visit is a state machine**: every action (arrive, verify, start, extend, check out) is a state transition, written to an event log. The security console, TA screens and admin dashboard are all views over that one log.

| Role | Primary job | Can do |
| --- | --- | --- |
| TA team | Schedule candidates, manage running interviews | Create/edit/cancel visits and slots, upload candidate photo, extend a running slot in 15-minute steps |
| Interviewer | Run the interview, give feedback | See own interviews for the day, submit feedback |
| Security | Run the gate and lobby | View today's queue, verify photo + ID, hand over the visitor badge, start/end slots, receive overtime and extension alerts, deny entry |
| Admin | Oversee and configure | Everything read-only, manage users/roles, cabins, slot rules, feedback templates, reports and audit log |

## Requirements analysis

The eight features hold together, but they left several decisions open that change the data model. Stakeholders confirmed the decisions below on 8 Dec 2026; only the check-in and grace windows are still assumptions.

| Topic | Why it matters | Decision |
| --- | --- | --- |
| Reference photo (feature 4) | Security can only match a face against a photo already on file | TA uploads it when scheduling the visit; security also captures a live gate photo for the audit trail |
| Rounds per visit | A candidate often meets 2–3 panels in one visit | A visit holds one or more interview slots |
| Extensions (feature 5) | Someone must decide whether an interview runs long | TA extends a running slot in 15-minute steps; security is notified of the new end time |
| Next candidate (feature 6) | The next person may need the same cabin or a different panel | Queue ordered by slot start; a cabin is released only on check-out or slot end |
| Interviewer access | Feedback (feature 8) comes from the panel | Interviewer role in v1: panel members sign in and submit feedback themselves |
| Visitor badge | Decides whether badges need tracking | Not tracked: security hands every candidate the common visitor badge at entry |
| Offices and cabins | Sizes scheduling and filters | One office with 5 interview cabins at launch; a location column keeps more offices possible later |
| Sign-in | Staff accounts and access control | Google SSO |
| Record retention | Photos and contact details are personal data | Visit records kept for 3 years; ID numbers masked |
| Candidate entry | Avoids re-typing if an ATS exists | Entered by TA in the web app; ATS/HRMS integration in a later phase |
| Candidate notifications | Channel cost and setup | Email invite only; no SMS for now |
| Volume | Sizes the queue UI and hosting | 10–15 candidates a day; up to 50 on weekend drive days |
| Early, late and no-show arrivals | Gate staff need clear rules | Assumed: check-in opens 30 min before the slot; no-show after a 20 min grace period; both configurable |

## Visit lifecycle

Each visit moves through a fixed set of states, and only the listed actions can move it. Overtime is the one loop: an approved extension sends the visit back to In interview with a new end time.

&#91;embedded content: visit lifecycle · 9 states\]

With several rounds, a visit returns from the end of one slot to In interview for the next one before it is checked out. Cancelled and rescheduled visits leave from Scheduled the same way No-show does.

## System architecture

A modular monolith is the right size: one NestJS API and one worker process, both stateless and horizontally scalable, over PostgreSQL and Redis. Microservices would add operational cost with no benefit at 10–15 candidates a day (up to 50 on drive days): one API and one worker instance carry that easily, with a second API instance for availability.

&#91;embedded content: system architecture · 3 layers\]

The browser uploads and views photos directly in object storage through short-lived pre-signed URLs from the API. The worker publishes its alerts through the same Redis adapter, so every connected security screen receives them.

## Recommended tech stack

Use a TypeScript monorepo so the front end and API share one set of types and validation schemas. The choices below favour mature, well-documented libraries a mid-size team can hire for.

| Layer | Choice | Why | Alternative |
| --- | --- | --- | --- |
| Repo | pnpm workspaces + Turborepo: `apps/web`, `apps/api`, `packages/shared` | Shared DTOs, Zod schemas and enums; one CI pipeline | Nx |
| Front end | React 18 + TypeScript + Vite | Fast builds, the team's requested stack | Next.js (not needed: internal app, no SEO) |
| UI kit | MUI (or Ant Design) | Strong data tables, date pickers, dialogs out of the box | shadcn/ui + Tailwind |
| Server state | TanStack Query | Caching, refetch, and easy cache updates from socket events | RTK Query |
| Client state | Zustand (auth, UI prefs only) | Small; most state is server state | Redux Toolkit |
| Forms | React Hook Form + Zod | Same schema validates on client and server | Formik + Yup |
| Charts | Recharts or Apache ECharts | Admin dashboard KPIs | Chart.js |
| API | Node.js 22 LTS + NestJS | Modules, guards for role-based access, DI, built-in WebSocket gateway, Swagger | Express + TypeScript |
| ORM | Prisma | Type-safe queries, migrations; raw SQL where needed (exclusion constraints) | TypeORM, Drizzle |
| Database | PostgreSQL 16 | Relational integrity, range types to stop double-booked rooms, JSONB for feedback forms | MySQL 8 |
| Timers and jobs | Redis + BullMQ delayed jobs | Reliable "fire at slot end" events that survive restarts; retries | Agenda (Mongo), pg-boss (Postgres only) |
| Real time | Socket.IO with Redis adapter | Rooms per location/role; works across several API instances | Server-Sent Events |
| Files | S3 or Azure Blob, pre-signed URLs | Photos never pass through or sit on the API server | MinIO on-prem |
| Auth | Google SSO (OIDC, company Workspace domain only) + short-lived JWT | Staff already have company accounts; no passwords to manage | Email + password with bcrypt |
| Notifications | In-app (socket + toast + sound), email via Nodemailer/SES, optional Teams/Slack webhook | Security must not miss an expiry | Twilio SMS |
| Invite QR | `qrcode` + QR in the invite email, scanned at the gate | Fast lookup at check-in | Search by name or phone |
| Camera | Browser `getUserMedia` on the security desk | Live gate photo without extra hardware | USB document scanner |
| Quality | Vitest, Supertest, Playwright, ESLint, Prettier | Unit, API and end-to-end coverage | Jest, Cypress |
| Observability | Pino logs, OpenTelemetry, Sentry | Trace a missed notification end to end | Datadog |
| Deploy | Docker, managed Postgres + Redis, CI/CD pipeline | Repeatable environments (dev, staging, prod) | Kubernetes later if scale needs it |

## Database design (PostgreSQL)

Twelve tables cover the workflow. `visits` and `interview_slots` hold current state; `visit_events` is an append-only log that drives the audit trail and the admin dashboard. All timestamps are stored as `timestamptz` in UTC and shown in each location's time zone.

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | id, name, email, role (ADMIN, SECURITY, TA, INTERVIEWER), location\_id, is\_active | Created on first Google sign-in; role set by Admin |
| `locations` | id, name, address, timezone, checkin\_window\_min, grace\_min | One office at launch |
| `rooms` | id, location\_id, name, capacity, is\_active | Interview cabins (5 at launch) |
| `candidates` | id, full\_name, email, phone, photo\_key, id\_type, id\_last4 | Unique on (email, phone) to avoid duplicates; full ID number never stored |
| `visits` | id, candidate\_id, location\_id, ta\_owner\_id, position\_title, visit\_date, status, qr\_token, check\_in\_at, check\_out\_at | One per candidate per day; status = the state machine above |
| `interview_slots` | id, visit\_id, room\_id, round\_no, interviewer\_ids, start\_at, end\_at, actual\_start\_at, actual\_end\_at, status, version | `version` increments on each extension so stale timer jobs are ignored |
| `extensions` | id, slot\_id, extended\_by, minutes (15), reason, created\_at | One row per 15-minute extension by TA |
| `gate_photos` | id, visit\_id, photo\_key, captured\_by, captured\_at, match\_result | Live photo at the gate |
| `visit_events` | id, visit\_id, type, from\_status, to\_status, actor\_id, payload (jsonb), created\_at | Append-only; never updated or deleted |
| `notifications` | id, recipient\_user\_id or recipient\_role, location\_id, type, visit\_id, slot\_id, read\_at | Missed alerts are shown on next login |
| `feedback` | id, slot\_id, submitted\_by (interviewer), recommendation (STRONG\_HIRE … NO\_HIRE), rating, criteria (jsonb), comments, submitted\_at | One per slot per interviewer; `criteria` follows a configurable template |
| `feedback_templates` | id, name, criteria (jsonb), is\_default | Admin-managed scorecards |

Integrity rules worth enforcing in the database, not just the API:

- No double-booked cabin: `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at) WITH &&)` on `interview_slots` (needs the `btree_gist` extension).
- One feedback per interviewer per slot: unique index on `feedback (slot_id, submitted_by)`.
- Valid transitions only: a check in the service layer plus a `CHECK` on allowed status values.
- Indexes: `visits (location_id, visit_date, status)`, `interview_slots (room_id, start_at)`, `interview_slots (status, end_at)` for the expiry sweeper, `visit_events (visit_id, created_at)`.

## API design

A versioned REST API (`/api/v1`) handles every command; Socket.IO pushes the resulting changes. Each state change is a dedicated action endpoint rather than a generic PATCH, so the server can validate the transition and log who did it.

| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/google/callback` | All | Exchange the Google SSO code for a session |
| GET | `/me` | All | Current user, role, location |
| POST | `/candidates` | TA | Create candidate (dedupe on email + phone) |
| POST | `/uploads/presign` | TA, Security | Pre-signed URL for a photo upload |
| POST | `/visits` | TA | Create visit with one or more slots; sends the invite email with QR |
| PATCH | `/visits/:id` | TA | Reschedule or edit (only while SCHEDULED) |
| POST | `/visits/:id/cancel` | TA | Cancel with reason |
| GET | `/visits?date=&status=` | TA, Security, Admin | Day list / queue, filtered |
| GET | `/visits/lookup?qr=` | Security | Find a visit by scanning the invite QR |
| POST | `/visits/:id/arrive` | Security | Mark arrived; attach gate photo |
| POST | `/visits/:id/verify` | Security | Record photo/ID match: approve (checked in, visitor badge handed over) or deny |
| POST | `/slots/:id/start` | Security | Send to cabin; starts the slot timer |
| POST | `/slots/:id/extend` | TA | Add 15 minutes (optional reason); security notified |
| POST | `/slots/:id/end` | Security | End this round (moves to next round or to check-out) |
| POST | `/visits/:id/checkout` | Security | Close the visit |
| GET | `/interviewer/slots?date=` | Interviewer | Own interviews for the day |
| POST | `/slots/:id/feedback` | Interviewer | Submit feedback |
| GET | `/admin/metrics?from=&to=` | Admin | Dashboard aggregates |
| GET | `/admin/events?visitId=` | Admin | Audit trail |
| CRUD | `/admin/users`, `/admin/rooms`, `/admin/feedback-templates` | Admin | Configuration |

Real-time events (Socket.IO). Clients join rooms such as `loc:{id}:security`, `loc:{id}:ta` and `admin`:

| Event | Sent to | When |
| --- | --- | --- |
| `visit.created` / `visit.updated` | Security, Admin | Any visit change |
| `visit.arrived` | TA owner | Candidate reached the gate |
| `slot.warning` | Security, TA owner | 10 min before slot end (configurable) |
| `slot.expired` | Security, TA owner, Admin | Slot end reached and visit not checked out |
| `slot.extended` | Security, Admin | TA added 15 minutes; carries the new end time |
| `queue.updated` | Security | A cabin or slot frees up; next candidate highlighted |
| `metrics.tick` | Admin | Throttled dashboard refresh (every 10–30 s) |

The front end treats socket events as signals to update or invalidate TanStack Query caches; REST stays the source of truth, so a missed event is fixed on the next refetch.

## Time-slot engine (expiry, extension, next candidate)

Slot expiry runs on server-side delayed jobs, never on browser timers, so an alert fires even if every security screen is closed. A one-minute sweeper backs the jobs up.

1. **Start.** `POST /slots/:id/start` sets `actual_start_at` and status IN\_INTERVIEW, then schedules two BullMQ delayed jobs: `slot-warning` at end − 10 min and `slot-expire` at `end_at`. Job ids include the slot `version` (e.g. `expire:{slotId}:v3`).
2. **Warning.** The warning job emits `slot.warning` to security and the TA owner; both see an amber countdown on that card.
3. **Expiry.** The expire job loads the slot; if the stored `version` no longer matches, it exits (the slot was extended or ended). Otherwise it sets status OVERTIME, writes a `visit_events` row, creates `notifications` rows and emits `slot.expired` with a sound and a pinned alert.
4. **Decision.** TA decides whether the interview runs on. If TA extends, security is told the new end time; if not, security ends the slot and checks the candidate out.
5. **Extension.** TA taps **+15 min** (optional reason), as many times as needed. The API checks whether the cabin is booked next. If it is free, it sets the new `end_at`, increments `version`, removes the old jobs, schedules new ones and emits `slot.extended` to security. If it clashes, TA is warned and offered a free cabin or a delay for the next candidate.
6. **End / check-out.** Ending the last round frees the cabin and closes the visit; security collects the common visitor badge at exit as usual. The API emits `queue.updated`.
7. **Next candidate.** The queue view ranks waiting candidates by slot start, filtered to cabins now free, and highlights the first one with a "Send in" button.
8. **Safety net.** A cron job every minute finds slots with status IN\_INTERVIEW and `end_at` < now that have no expiry event, and raises them. This covers a Redis restart or a lost job.

Time rules: the server clock is the only clock that counts; the browser receives `end_at` and the server time offset and renders the countdown from those. All windows (check-in opens, grace period, warning lead time, extension step) are per-location settings.

## Front-end plan (React)

One React app serves all four roles; routes and menus are gated by role. The security console is designed for a desk tablet or large monitor that stays open all day.

| Role | Screen | What it shows / does |
| --- | --- | --- |
| TA | Schedule visit | Candidate form (photo upload, contact, position), one or more rounds with cabin, interviewers and time; conflict warnings as you type |
| TA | My visits | Today / upcoming / past, status chips, reschedule, cancel |
| TA | Running interviews | Live countdowns; a +15 min button on each slot (also on the expiry toast) |
| Interviewer | My interviews | Today's slots with candidate name, photo and cabin |
| Interviewer | Feedback | Pending feedback list; scorecard form from the template |
| Security | Today's queue (home) | Columns: Expected → Arrived → In interview → Overtime → Checked out; live countdown on each card; search for drive days of 50 candidates |
| Security | Check-in drawer | QR scan or search, reference photo beside live camera capture, ID last-4 check, approve or deny entry |
| Security | Alerts panel | Pinned warnings, expiries and extensions with the new end time; End slot action; sound on new alert |
| Admin | Dashboard | KPIs and charts (see Admin dashboard section), live |
| Admin | Visit explorer | Search any visit, full event timeline |
| Admin | Settings | Users and roles, cabins, time rules, feedback templates |

Suggested structure (feature folders, not type folders):

```
apps/web/src/
  app/            # router, providers, role guards, layout
  features/
    auth/
    visits/       # TA scheduling, lists
    security/     # queue board, check-in drawer, alerts
    slots/        # countdown, extension dialogs
    feedback/
    admin/        # dashboard, explorer, settings
  shared/
    api/          # typed client generated from OpenAPI
    realtime/     # socket provider -> query cache updates
    ui/           # design-system wrappers
    hooks/ utils/
```

State: TanStack Query for everything from the server, a socket provider that maps events to cache updates, Zustand only for session and UI preferences. Generate the API client from the NestJS Swagger spec (e.g. `orval`) so types never drift.

## Security, privacy and audit

The app holds candidate photos and contact details, so treat it as a personal-data system from the start.

- **Access control:** role-based guards on every endpoint, plus location scoping (security staff see only their office). Admin actions require a recent re-login.
- **Authentication:** Google SSO (OIDC), limited to the company's Workspace domain; short-lived access tokens with refresh tokens in httpOnly, SameSite cookies; automatic logout on shared security desks after inactivity.
- **Photos:** private bucket, upload and view through pre-signed URLs valid for minutes; images resized and EXIF-stripped on upload.
- **ID details:** store the ID type and last four digits only.
- **Retention:** visit records, photos and feedback are kept for 3 years; a scheduled job then deletes the photos and anonymises the candidate's details. The period stays an Admin setting.
- **Consent:** the invite email links to a short privacy notice; the candidate confirms at check-in.
- **Audit:** every state change, extension and admin change goes to `visit_events` / an admin audit table with actor, time and before/after values. Rows are never edited.
- **App security:** Helmet headers, CORS allow-list, rate limiting on auth and lookup endpoints, Zod validation on every input, parameterised queries via Prisma, dependency scanning in CI, secrets in a vault, TLS everywhere.

## Admin dashboard

The dashboard answers three questions: what is happening right now, are interviews running on time, and is the process improving. Live tiles update over the socket; trend charts query `visit_events` aggregates (a materialised view refreshed every few minutes keeps them fast).

| Widget | Metric | Type |
| --- | --- | --- |
| Live now | Expected today, in lobby, in interview, overtime, checked out | Live tiles |
| Overtime alerts | Slots past end time and how long they have run over | Live list |
| On-time start rate | Share of slots started within 5 min of schedule | Trend line |
| Lobby wait | Median and 90th-percentile minutes from arrival to slot start | Trend line |
| Overrun | Share of slots extended; number of 15-min extensions | Trend + bar by TA |
| No-show rate | No-shows ÷ scheduled, by day and by TA owner | Bar |
| Cabin utilisation | Booked and actual minutes per cabin per day (5 cabins) | Heatmap |
| Feedback SLA | Share of slots with feedback within 24 h; overdue list by interviewer | Tile + list |
| Denied entries | Count and reasons | Table |

Filters: date range, location, TA owner, position. Every tile drills down to the visit list behind it, and every visit opens its event timeline. CSV export for each table.

## DevOps, testing and deployment

- **Environments:** local (Docker Compose: Postgres, Redis, MinIO, Mailpit), dev, staging, production.
- **CI/CD:** on every pull request run lint, type-check, unit and API tests, Prisma migration check and a Playwright smoke test; on merge build Docker images and deploy to staging; production by tagged release with a manual approval gate.
- **Hosting:** containers on a managed service (Azure App Service / Container Apps, AWS ECS, or similar), managed PostgreSQL with point-in-time recovery, managed Redis. Run at least two API instances; the Socket.IO Redis adapter and BullMQ both work across instances.
- **Workers:** run BullMQ workers as a separate process from the HTTP API so heavy traffic never delays an expiry alert.
- **Tests that matter most:** the visit state machine (every allowed and forbidden transition), slot timing with fake clocks (warning, expiry, extension, version mismatch), room-overlap constraint, and an end-to-end run TA → security → extension → check-out → feedback.
- **Monitoring:** health checks for API, worker, DB and Redis; alert if the expiry queue backs up or the sweeper finds missed expiries; Sentry for front-end and API errors.
- **Backups:** daily DB snapshots plus PITR; object storage versioning on the photo bucket; a restore rehearsal before go-live.

## Delivery roadmap

Plan for about 13 weeks to go-live, with a working end-to-end MVP (TA → security → timed slot → check-out) demoed after week 9. These durations are estimates; refine them once the open questions are answered.

&#91;embedded content: delivery roadmap · 6 phases, 3 gates\]

Build the slot engine (phase 3) on top of a working check-in flow, not before it: the timers are only testable once real visits move through the states. Later phase: ATS/HRMS integration for candidate entry, SMS invites, more offices, and a visitor self-check-in kiosk.

## Confirmed decisions

- [ ] Who supplies the reference photo: TA, the candidate through the invite link, or both?

  Decided: TA uploads the photo when scheduling the visit.
- [ ] Who approves extensions, and should short extensions be auto-approved? Up to how many minutes?

  Decided: TA extends in 15-minute steps; security is notified of the new end time.
- [ ] Do interviewers need their own login to submit feedback, or does TA enter it in v1?

  Decided: yes, interviewers get their own login in v1 and submit feedback.
- [ ] Physical numbered badges, printed QR badges, or both?

  Decided: neither; a common visitor badge is handed over at security, not tracked in the app.
- [ ] How many office locations at launch, and do they share rooms or security staff?

  Decided: one office with 5 interview cabins for now.
- [ ] Which SSO provider does the organisation use?

  Decided: Google SSO.
- [ ] How long may candidate photos and details be kept (HR/legal sign-off)?

  Decided: keep records for 3 years.
- [ ] Should candidates receive SMS as well as email invites?

  Decided: not required for now; email only.
- [ ] Is there an existing ATS or HRMS to pull candidates from instead of re-typing them?

  Decided: TA enters candidates in the web app; integrations come in a later phase.
- [ ] Peak volume: candidates per day per location (sizes the queue UI and capacity)?

  Decided: 10–15 candidates a day; weekend drives up to 50 a day.
