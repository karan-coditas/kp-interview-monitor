# Interview Visitor Management System – Business Requirements Document

Dec 14, 2026 · @Karan

## 1. Document control and purpose

This BRD defines what the Interview Visitor Management System (IVMS) must do for v1. It covers the full application: React + shadcn/ui front end, Node.js back end, PostgreSQL database and Docker-based deployment. It is the baseline for design, build, UAT and sign-off, and it builds on the E2E Technical Plan dated 8 Dec 2026.

| Item | Value |
| --- | --- |
| Document | Business Requirements Document (BRD) |
| Product | Interview Visitor Management System (IVMS) |
| Version | 1.0 (draft for review) |
| Source | Interview Visitor Management System – E2E Technical Plan, 8 Dec 2026 |
| Stakeholder decisions | Confirmed 8 Dec 2026 (see section 15 for open assumptions) |
| Intended readers | Business sponsor, TA lead, Security/Facilities lead, HR/Legal, Engineering, QA, DevOps |

**How to read this document**

- Requirements carry an ID (for example FR-SEC-04) so design, code, tests and UAT can trace back to them.
- Priority uses MoSCoW: **Must** (v1 go-live blocker), **Should** (v1 if time allows), **Could** (later phase).
- "Shall" means mandatory; "should" means desired.
- Technology choices in section 9 are fixed for v1 unless the change board approves a deviation.

## 2. Business context and objectives

Interview visits today rely on manual coordination between TA, the security desk and interviewers. IVMS replaces this with one system that tracks each visitor from scheduling to feedback. The office receives 10–15 candidates a day and up to 50 on weekend drive days, across 5 interview cabins.

**Problem statement**

- Security has no reliable list of who is expected, when, and for which cabin.
- Identity checks depend on memory or paper; there is no reference photo to compare against.
- Interviews overrun without anyone being alerted, which delays the next candidate and blocks cabins.
- Extension decisions are made verbally and are not recorded.
- Feedback arrives late or not at all, and there is no audit trail of who entered the building and when.
- Leadership has no data on lobby wait times, no-shows, cabin use or interview punctuality.

**Business objectives**

| ID | Objective | Success measure (target within 3 months of go-live) |
| --- | --- | --- |
| BO-1 | Every interview visitor is scheduled and tracked in one system | 100% of interview visitors have a visit record before arrival |
| BO-2 | Faster, verified entry at the gate | Median gate check-in under 2 minutes; 100% of entries verified against a reference photo |
| BO-3 | Interviews start and end on time | 80% of slots start within 5 minutes of schedule; 100% of overruns raise an alert within 1 minute |
| BO-4 | Controlled extensions | 100% of extensions recorded with actor, time and new end time |
| BO-5 | Timely feedback | 90% of slots have interviewer feedback within 24 hours |
| BO-6 | Full auditability and data compliance | Every state change logged; records retained 3 years, then anonymised |
| BO-7 | Operational visibility | Live admin dashboard with KPIs refreshed at most every 30 seconds |

## 3. Stakeholders and user roles

Four system roles use IVMS; candidates interact only through the email invite and at the gate. Each staff user has exactly one role, assigned by an Admin.

**Stakeholders**

| Stakeholder | Interest | Responsibility in this project |
| --- | --- | --- |
| Business sponsor (HR / Operations head) | Faster, safer, measurable hiring logistics | Approves scope, budget and sign-off |
| TA team | Smooth scheduling and running of interviews | Primary users; UAT for scheduling and extensions |
| Security / Facilities | Controlled entry, clear queue, overrun alerts | Primary users; UAT for gate and queue |
| Interviewers / hiring panels | See their slots, submit feedback quickly | Users; UAT for feedback |
| HR / Legal | Personal-data handling and retention | Approves privacy notice and retention policy |
| IT / InfoSec | Google Workspace SSO, hosting, security | Approves architecture, access, pen test |
| Engineering, QA, DevOps | Build, test, run | Deliver against this BRD |
| Candidates | Clear invite, quick entry | Receive invite email, present QR and ID at the gate |

**Role permission matrix**

| Capability | TA | Interviewer | Security | Admin |
| --- | --- | --- | --- | --- |
| Create / edit / cancel / reschedule visits | Yes | No | No | Read-only |
| Upload candidate reference photo | Yes | No | No | No |
| View today's queue | Own visits | Own slots | All (own location) | All |
| Scan QR, verify photo + ID, approve or deny entry | No | No | Yes | No |
| Capture live gate photo | No | No | Yes | No |
| Start / end slot, check out | No | No | Yes | No |
| Extend a running slot (+15 min) | Yes | No | No | No |
| Receive warning, expiry and extension alerts | Own visits | No | Yes | Expiry only |
| Submit interview feedback | No | Own slots | No | No |
| View feedback | Own visits | Own submissions | No | Yes |
| Dashboard, reports, audit log | Own visits | No | No | Yes |
| Manage users, roles, cabins, rules, templates | No | No | No | Yes |

## 4. Scope

v1 covers one office with 5 cabins and the full journey from scheduling to feedback; integrations, SMS and multi-office operation come later.

**In scope (v1)**

1. Google SSO sign-in restricted to the company Workspace domain, with role-based access.
2. Candidate records with reference photo, contact details and masked ID (type + last 4 digits).
3. Visit scheduling with one or more interview rounds (slots), each with cabin, interviewers and time; conflict detection.
4. Email invite with QR code and privacy notice link.
5. Security console: today's queue, QR scan or search, photo match with live gate photo, ID check, approve or deny entry.
6. Timed interview slots with server-side warning and expiry alerts, TA extensions in 15-minute steps, and a safety-net sweeper.
7. Next-candidate queue that highlights who to send in when a cabin frees up.
8. Check-out and visit closure.
9. Interviewer portal: own interviews and template-based feedback.
10. Admin: live dashboard, visit explorer with event timeline, audit log, settings (users, cabins, time rules, feedback templates), CSV export.
11. Retention job: anonymise candidate data and delete photos after 3 years.
12. Dockerised deployment for local, dev, staging and production.

**Out of scope (v1)**

- ATS / HRMS integration (candidates are entered manually by TA).
- SMS or WhatsApp notifications to candidates.
- Tracking of physical visitor badges (a common badge is handed over and collected manually).
- Multiple offices in operation (the data model supports it; UI and rollout do not).
- Visitor self-check-in kiosk.
- Non-interview visitors (vendors, guests, deliveries).
- Automated face recognition; the photo match is a human decision by security.
- Native mobile apps (the web app is responsive for tablets).

**Later phases (candidate backlog)**

ATS/HRMS integration, SMS invites, additional offices, self-check-in kiosk, Teams/Slack alert webhooks, calendar (Google Calendar) invites for interviewers.

## 5. To-be business process and visit lifecycle

Every visit is a state machine: each action (arrive, approve, start, extend, end, check out) is a state transition written to the event log. The TA screens, security console and admin dashboard are all views over that one log.

```mermaid
stateDiagram-v2
    [*] --> Scheduled: TA creates visit
    Scheduled --> Arrived: Security - arrive + gate photo
    Scheduled --> NoShow: System - grace elapsed
    Scheduled --> Cancelled: TA cancels
    Arrived --> CheckedIn: Security - approve
    Arrived --> Denied: Security - ID check fails
    CheckedIn --> InInterview: Security - start slot
    InInterview --> CheckedIn: Security - end round (more rounds)
    InInterview --> Overtime: System - end time reached
    Overtime --> InInterview: TA - +15 min
    InInterview --> CheckedOut: Security - end last round
    Overtime --> CheckedOut: Security - end, check out
    NoShow --> [*]
    Cancelled --> [*]
    Denied --> [*]
    CheckedOut --> [*]
    state "No-show" as NoShow
    state "Checked in" as CheckedIn
    state "In interview" as InInterview
    state "Checked out" as CheckedOut
```

With several rounds, a visit goes back from In interview to Checked in (waiting) after each round until the last one ends. Rescheduling keeps the visit in Scheduled with new times; Cancelled, No-show and Denied end the visit without check-in.

**End-to-end process**

1. **Schedule** — TA creates the candidate (with reference photo) and the visit with one or more rounds; the candidate gets an email invite with QR.
2. **Arrive** — the candidate shows the QR at the gate; Security opens the visit and captures a live photo.
3. **Verify** — Security compares reference and live photos and checks the ID's last 4 digits, then approves (badge handed over) or denies.
4. **Wait** — the candidate waits in the lobby; the queue highlights them when their cabin is free.
5. **Interview** — Security sends them in; the server starts the slot timer; Security and TA get a warning 10 min before the end.
6. **Extend or end** — at the end time the slot turns Overtime; TA extends in 15-min steps or Security ends the round.
7. **Check out** — after the last round Security checks the candidate out and collects the badge; the cabin goes to the next candidate.
8. **Feedback** — each interviewer submits feedback against the template within 24 hours.

## 6. Functional requirements

IVMS has eleven functional modules; 6.1–6.11 list each requirement with an ID and a MoSCoW priority. Reporting requirements are in section 12.

### 6.1 Authentication and user management (AUTH)

| ID | Requirement | Priority |
| --- | --- | --- |
| AUTH-01 | Users shall sign in with Google SSO (OIDC); only accounts on the company Workspace domain are accepted. | Must |
| AUTH-02 | A first sign-in shall create a user with no role, who sees a "waiting for access" page until an Admin assigns a role. | Must |
| AUTH-03 | An Admin shall assign exactly one role (Admin, Security, TA, Interviewer) and one location per user, and can deactivate users. | Must |
| AUTH-04 | Sessions shall use short-lived access tokens (15 min) and refresh tokens in httpOnly, Secure, SameSite cookies. | Must |
| AUTH-05 | Sessions shall end after a configurable idle period per role (default 30 min; security desk default 12 h shift). | Must |
| AUTH-06 | Admin configuration changes shall require a sign-in within the last 15 minutes. | Should |
| AUTH-07 | Every API endpoint and UI route shall enforce role and location scoping; unauthorised access returns 403 and is logged. | Must |

### 6.2 Candidate management (CAN)

| ID | Requirement | Priority |
| --- | --- | --- |
| CAN-01 | TA shall create a candidate with full name, email, phone, ID type and ID last 4 digits, plus a reference photo. Name, email, phone and photo are mandatory. | Must |
| CAN-02 | The system shall detect duplicates on email + phone and offer to reuse the existing candidate. | Must |
| CAN-03 | Reference photos shall be JPEG or PNG up to 5 MB, resized to max 1024 px, EXIF-stripped and stored in private object storage. | Must |
| CAN-04 | The system shall never accept or store a full ID number; only the ID type and last 4 digits. | Must |
| CAN-05 | TA can edit candidate details until the candidate's first check-in; every change is logged. | Should |
| CAN-06 | TA can search candidates by name, email or phone when scheduling. | Should |

### 6.3 Visit scheduling (VIS)

| ID | Requirement | Priority |
| --- | --- | --- |
| VIS-01 | TA shall create a visit for a candidate on a date, with a position title and one or more interview rounds. | Must |
| VIS-02 | Each round shall have a cabin, one or more interviewers, a start and an end time (default length set per location, e.g. 60 min). | Must |
| VIS-03 | The system shall prevent double-booking a cabin, both in the API and by a database constraint, and show the conflict while TA is typing. | Must |
| VIS-04 | The system shall warn (not block) when an interviewer is booked on overlapping slots. | Should |
| VIS-05 | Rounds within one visit shall not overlap and are numbered by start time. | Must |
| VIS-06 | A candidate shall have at most one visit per day. | Must |
| VIS-07 | TA can edit or reschedule a visit only while it is Scheduled; rescheduling re-sends the invite. | Must |
| VIS-08 | TA can cancel a visit with a mandatory reason; the candidate receives a cancellation email. | Must |
| VIS-09 | TA shall see "My visits" split into today, upcoming and past, filterable by status, date and position. | Must |
| VIS-10 | A visit not checked in by first slot start + grace period (default 20 min) shall become No-show automatically, and the TA owner is notified. | Must |

### 6.4 Candidate invitations (INV)

| ID | Requirement | Priority |
| --- | --- | --- |
| INV-01 | On visit creation the system shall email the candidate an invite with date, time, address, position, what to bring (photo ID), a QR code and a privacy-notice link. | Must |
| INV-02 | The QR code shall carry only a random opaque token (no personal data), valid for the visit date only. | Must |
| INV-03 | Reschedule and cancel shall send updated emails; rescheduling invalidates the old QR token. | Must |
| INV-04 | Email delivery failures shall be logged and shown to TA on the visit. | Should |
| INV-05 | Admin can edit the invite and cancellation email templates. | Could |

### 6.5 Security gate and check-in (SEC)

| ID | Requirement | Priority |
| --- | --- | --- |
| SEC-01 | Security's home screen shall be today's queue board with columns Expected, Arrived, In interview, Overtime, Checked out; each card shows name, photo, position, slot time, cabin and a live countdown. | Must |
| SEC-02 | The board shall support search by name or phone and stay usable with 50 visits on drive days. | Must |
| SEC-03 | Security shall open a visit by scanning the invite QR (webcam or USB scanner); an invalid, cancelled or wrong-date QR shows a clear error. | Must |
| SEC-04 | Check-in shall open 30 min before the first slot (configurable); an earlier arrival shows a warning and needs an override reason. | Must |
| SEC-05 | Marking a visitor as arrived shall capture a live gate photo with the desk camera and attach it to the visit. | Must |
| SEC-06 | The verification drawer shall show the reference photo beside the live photo, plus ID type and last 4; security records match / no match and the ID check. | Must |
| SEC-07 | Approve shall move the visit to Checked in, record that the common visitor badge was handed over, and record the candidate's privacy-notice confirmation. | Must |
| SEC-08 | Deny shall require a reason (from a list plus free text), move the visit to Denied, and notify the TA owner at once. | Must |
| SEC-09 | The TA owner shall be notified in real time when their candidate arrives. | Must |
| SEC-10 | The console shall be optimised for a desk tablet or large monitor, with keyboard shortcuts for scan, search and approve. | Should |

### 6.6 Time-slot engine (SLT)

| ID | Requirement | Priority |
| --- | --- | --- |
| SLT-01 | Security shall start a slot ("Send to cabin"); the system records the actual start, sets the slot to In interview and schedules the warning and expiry timers. | Must |
| SLT-02 | A warning shall fire at end time − 10 min (configurable) to Security and the TA owner, turning the card amber. | Must |
| SLT-03 | At end time, a slot not yet ended shall become Overtime and raise a pinned alert with sound to Security, the TA owner and Admin. | Must |
| SLT-04 | Timers shall run on the server and fire even when no screen is open; alerts missed while offline appear on next sign-in. | Must |
| SLT-05 | TA shall extend a running or overtime slot by 15 min per click, with an optional reason and no limit on repeats; each extension is recorded. | Must |
| SLT-06 | Before extending, the system shall check the cabin's next booking; on a clash TA is warned and offered a free cabin or a delay for the next candidate. | Must |
| SLT-07 | An extension shall notify Security with the new end time and replace the old timers with new ones. | Must |
| SLT-08 | Security shall end a slot; with rounds remaining the visit waits for the next round, otherwise it is ready for check-out. | Must |
| SLT-09 | Ending a slot early shall free the cabin immediately. | Must |
| SLT-10 | A sweeper shall run every minute and raise any expiry that was missed (e.g. after a Redis restart). | Must |
| SLT-11 | Countdowns shall be computed from server time; the browser clock is never trusted. | Must |

### 6.7 Queue and next candidate (QUE)

| ID | Requirement | Priority |
| --- | --- | --- |
| QUE-01 | When a cabin frees up, the queue shall rank checked-in candidates by slot start, filter to cabins now free, and highlight the first with a "Send in" button. | Must |
| QUE-02 | Queue changes shall appear on every security screen within 2 seconds. | Must |
| QUE-03 | A waiting candidate delayed by an extension shall show "delayed by N min" on their card. | Should |
| QUE-04 | Security can move a waiting candidate to another free cabin; the TA owner and interviewers are notified. | Should |

### 6.8 Check-out (CHK)

| ID | Requirement | Priority |
| --- | --- | --- |
| CHK-01 | Security shall check out a visit after its last round ends, recording check-out time and badge return. | Must |
| CHK-02 | Security can check out early (candidate leaves, interview aborted) with a reason; remaining slots are cancelled and cabins freed. | Must |
| CHK-03 | Visits still checked in at a configurable end-of-day time (default 21:00) shall be flagged to Security and Admin. | Should |

### 6.9 Interviewer portal and feedback (FBK)

| ID | Requirement | Priority |
| --- | --- | --- |
| FBK-01 | An interviewer shall see their own interviews for today and upcoming days: candidate name, photo, position, round, cabin and time. | Must |
| FBK-02 | When a slot ends, feedback shall become pending for each interviewer on that slot. | Must |
| FBK-03 | The feedback form shall follow the active template: recommendation (Strong hire, Hire, No hire, Strong no hire), overall rating 1–5, per-criterion scores and comments. | Must |
| FBK-04 | Each interviewer shall submit at most one feedback per slot (enforced by a unique index). | Must |
| FBK-05 | Submitted feedback can be edited for 24 hours, then locks; edits are logged. | Should |
| FBK-06 | Interviewers shall get an email reminder 4 hours after slot end if feedback is pending, and again at 24 hours, when it is flagged overdue. | Should |
| FBK-07 | The TA owner shall see all feedback for their visits; Admin sees all feedback. | Must |
| FBK-08 | An interviewer shall not see other panel members' feedback for a slot until they submit their own. | Should |

### 6.10 Notifications (NTF)

| ID | Requirement | Priority |
| --- | --- | --- |
| NTF-01 | In-app notifications shall arrive in real time as toasts, with sound for warning, expiry and extension alerts, and a notification centre with an unread count. | Must |
| NTF-02 | Notifications shall be stored; unread ones appear on next sign-in. | Must |
| NTF-03 | Email shall be sent for candidate invite, reschedule and cancel; interviewer slot assignment; and feedback reminders. | Must |
| NTF-04 | Security users shall not be able to mute overtime alert sounds. | Must |
| NTF-05 | Expiry alerts can also be posted to a Teams or Slack channel via webhook. | Could |

### 6.11 Administration and configuration (ADM)

| ID | Requirement | Priority |
| --- | --- | --- |
| ADM-01 | Admin shall manage users: role, location, active status. | Must |
| ADM-02 | Admin shall manage cabins (name, capacity, active); deactivating a cabin with future bookings shows the affected visits. | Must |
| ADM-03 | Admin shall manage per-location rules: time zone, check-in window, grace period, warning lead time, extension step, default slot length, end-of-day time. | Must |
| ADM-04 | Admin shall manage feedback templates (criteria, scale) and mark one as default. | Must |
| ADM-05 | Admin shall search any visit and open its full event timeline with actor, time and before/after values. | Must |
| ADM-06 | Every admin change shall be recorded in an admin audit log. | Must |
| ADM-07 | Admin can configure the retention period (default 3 years) and see when the next retention run will happen. | Should |

## 7. Business rules and configurable settings

The rules below apply across modules; the timing values are per-location settings an Admin can change without a release.

**Business rules**

| ID | Rule |
| --- | --- |
| BR-01 | A visit belongs to one candidate, one location and one TA owner, on one date. |
| BR-02 | A visit holds one or more slots (rounds); rounds run in start-time order and never overlap. |
| BR-03 | A cabin can hold only one slot at any moment; a cabin is released only when its slot ends or the visit is checked out. |
| BR-04 | Only the transitions in section 5 are allowed; every transition is written to the event log with actor and time. |
| BR-05 | Only TA can extend a slot, in steps of 15 minutes; Security cannot extend, only end. |
| BR-06 | The photo match is a human decision by Security; the system never auto-approves entry. |
| BR-07 | A denied visit cannot be checked in again the same day without a new visit created by TA. |
| BR-08 | Visits not checked in by first slot start + grace become No-show; a late arrival after No-show needs TA to reschedule. |
| BR-09 | Feedback can be submitted only by interviewers assigned to that slot, and only after the slot has started. |
| BR-10 | Event log rows are never edited or deleted, including by Admin. |
| BR-11 | The server clock is the only clock; all times are stored in UTC and shown in the location's time zone. |
| BR-12 | Records are kept for 3 years from the visit date, then photos are deleted and candidate details anonymised. |

**Configurable settings (per location)**

| Setting | Default | Allowed range |
| --- | --- | --- |
| Time zone | Asia/Kolkata | Any IANA zone |
| Check-in window before first slot | 30 min | 0–120 min |
| No-show grace period after first slot start | 20 min | 5–120 min |
| Warning lead time before slot end | 10 min | 1–30 min |
| Extension step | 15 min | Fixed at 15 min in v1 |
| Default slot length | 60 min | 15–240 min |
| End-of-day open-visit check | 21:00 | Any time |
| Feedback reminder / overdue | 4 h / 24 h | 1–72 h |
| Inactivity sign-out (security desk) | 12 h | 1–12 h |
| Inactivity sign-out (other roles) | 30 min | 5–240 min |
| Record retention | 3 years | 1–7 years (HR/Legal approval) |

## 8. Non-functional requirements

The load is small (up to 50 visits a day), so the non-functional bar is set by reliability of alerts and protection of personal data, not by scale.

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-01 | Performance | 95% of API reads respond in under 300 ms and writes in under 500 ms at 50 concurrent users. |
| NFR-02 | Performance | Pages load (first contentful paint) in under 2 s on the office network. |
| NFR-03 | Real time | State changes reach all connected screens within 2 s; expiry alerts fire within 60 s of end time in the worst case (sweeper). |
| NFR-04 | Availability | 99.5% monthly availability during office hours (08:00–22:00 local, 7 days). |
| NFR-05 | Resilience | At least 2 API containers; loss of one container, or a Redis restart, causes no lost alerts. |
| NFR-06 | Recovery | RPO 15 min (point-in-time recovery); RTO 4 h; restore rehearsed before go-live. |
| NFR-07 | Scalability | Architecture supports 5 offices and 500 visits a day without redesign (stateless API, shared Redis). |
| NFR-08 | Security | OWASP Top 10 and OWASP ASVS Level 2 controls; external pen test passed with no open High/Critical issues before go-live. |
| NFR-09 | Privacy | Personal data handled per the Digital Personal Data Protection Act 2023 (India) and company policy; data minimisation and retention enforced. |
| NFR-10 | Usability | Gate check-in completed in under 2 minutes by a trained guard; a new TA can schedule a visit without training in under 5 minutes. |
| NFR-11 | Accessibility | WCAG 2.1 AA for all staff screens (shadcn/ui on Radix primitives provides keyboard and screen-reader support). |
| NFR-12 | Responsiveness | Desktop (≥1280 px) and tablet (≥768 px) layouts; interviewer screens usable on mobile. |
| NFR-13 | Browser support | Latest two versions of Chrome, Edge, Firefox and Safari. |
| NFR-14 | Observability | Structured JSON logs, request tracing, error tracking and health checks for API, worker, DB and Redis. |
| NFR-15 | Maintainability | TypeScript strict mode end to end; 80% unit-test coverage on the state machine and slot engine; lint and type checks block merges. |
| NFR-16 | Portability | Every component runs as a Docker container; the same images are promoted from dev to production. |
| NFR-17 | Auditability | 100% of state changes and admin actions logged with actor, timestamp and before/after values. |

## 9. Technology stack and solution architecture

IVMS is a modular monolith in a TypeScript monorepo: a React + shadcn/ui single-page app, one Node.js (NestJS) API and one Node.js worker, over PostgreSQL and Redis, all shipped as Docker containers. At 10–15 visits a day (50 on drive days) microservices would add cost with no benefit.

```mermaid
flowchart TB
    B["Browser - React + shadcn/ui<br/>TA, Interviewer, Security, Admin"]
    G["Google SSO<br/>Workspace OIDC"]
    subgraph D["Docker app tier"]
        W["web - nginx<br/>serves React build"]
        A["api - NestJS<br/>REST + Socket.IO, RBAC, transitions"]
        K["worker - BullMQ<br/>timers, sweeper, emails, retention"]
    end
    E["Email<br/>SMTP / SES"]
    P[("PostgreSQL 16<br/>visits, slots, events")]
    R[("Redis 7<br/>jobs, socket adapter")]
    S[("Object storage<br/>photos - S3 / MinIO")]
    B -->|HTTPS| W
    B -->|REST + WebSocket| A
    B -.->|pre-signed URL upload / view| S
    A -->|OIDC| G
    A --> P
    A --> R
    K --> R
    K --> P
    K --> S
    K --> E
```

Data services run as containers locally and as managed services in production.

The API and worker are stateless and scale horizontally; the worker runs separately so heavy traffic never delays an expiry alert.

**Front end**

| Concern | Choice | Notes |
| --- | --- | --- |
| Framework | React 18 + TypeScript (strict) + Vite | Internal app, no SEO need, fast builds |
| UI components | shadcn/ui (Radix UI primitives) + Tailwind CSS | Components copied into `apps/web/src/components/ui`; themed with company brand tokens; accessible by default |
| Icons, toasts | lucide-react, Sonner (shadcn toast) | Sonner carries the alert toasts with sound |
| Data tables | shadcn Data Table on TanStack Table | Sorting, filtering, paging for visit lists and reports |
| Date and time | shadcn Calendar / Date Picker, date-fns + date-fns-tz | All display in the location time zone |
| Charts | shadcn Charts (Recharts) | Admin dashboard KPIs and trends |
| Routing | React Router 6 with role-based route guards | One app for all four roles |
| Server state | TanStack Query | Socket events update or invalidate the cache |
| Client state | Zustand | Session and UI preferences only |
| Forms and validation | React Hook Form + Zod (shared schemas) | Same schemas validate on the API |
| Real time | socket.io-client | Rooms per location and role |
| QR scanning and camera | html5-qrcode, browser getUserMedia | Webcam or USB scanner at the desk |
| API client | Generated from the OpenAPI spec (orval) | Types never drift from the API |

**Back end**

| Concern | Choice | Notes |
| --- | --- | --- |
| Runtime | Node.js 22 LTS | Shared language with the front end |
| Framework | NestJS 11 | Modules, guards for RBAC, DI, WebSocket gateway, Swagger |
| ORM | Prisma | Migrations and typed queries; raw SQL for the exclusion constraint |
| Validation | Zod (nestjs-zod) | Shared DTO schemas from `packages/shared` |
| Auth | Google OIDC (openid-client / Passport), JWT access + refresh tokens | Workspace domain restriction (`hd` claim check) |
| Jobs and timers | BullMQ on Redis 7 | Delayed slot-warning and slot-expire jobs, reminders, retention job |
| Real time | Socket.IO + Redis adapter | Works across several API containers |
| Files | S3-compatible object storage (AWS S3 / Azure Blob; MinIO in Docker locally), pre-signed URLs | Photos never pass through the API |
| Images | sharp | Resize and strip EXIF |
| Email | Nodemailer over SMTP / Amazon SES; Mailpit locally | Invite, reschedule, cancel, reminders |
| QR | qrcode | QR image embedded in the invite email |
| Logging and tracing | Pino, OpenTelemetry, Sentry | Trace an alert end to end |
| API docs | OpenAPI 3 via @nestjs/swagger | Source for the front-end client |

**Data and platform**

| Concern | Choice | Notes |
| --- | --- | --- |
| Database | PostgreSQL 16 with `btree_gist` | Range exclusion stops double-booked cabins; JSONB for feedback criteria |
| Cache / queue | Redis 7 | BullMQ queues and Socket.IO adapter |
| Containers | Docker, Docker Compose (local), container registry | One image each for web, API and worker |
| Monorepo | pnpm workspaces + Turborepo: `apps/web`, `apps/api`, `apps/worker`, `packages/shared` | One CI pipeline |
| Testing | Vitest, Supertest, Playwright, Testcontainers | Real Postgres and Redis in integration tests |
| CI/CD | GitHub Actions (or the company's CI) | Build, test, scan and push images |

## 10. Data requirements

Twelve PostgreSQL tables hold the data. `visits` and `interview_slots` carry current state; `visit_events` is the append-only log behind the audit trail and dashboard. All timestamps are `timestamptz` in UTC.

| Entity (table) | Key attributes | Personal data | Retention |
| --- | --- | --- | --- |
| Users (`users`) | id, name, email, role, location\_id, is\_active | Staff name, email | While employed + 1 year |
| Locations (`locations`) | id, name, address, timezone, check-in window, grace, warning lead, default slot length | No | Permanent |
| Cabins (`rooms`) | id, location\_id, name, capacity, is\_active | No | Permanent |
| Candidates (`candidates`) | id, full\_name, email, phone, photo\_key, id\_type, id\_last4 | Yes: name, contact, photo, masked ID | 3 years from last visit, then anonymised |
| Visits (`visits`) | id, candidate\_id, location\_id, ta\_owner\_id, position\_title, visit\_date, status, qr\_token, check\_in\_at, check\_out\_at, deny\_reason | Indirect | 3 years |
| Interview slots (`interview_slots`) | id, visit\_id, room\_id, round\_no, interviewer\_ids, start\_at, end\_at, actual\_start\_at, actual\_end\_at, status, version | No | 3 years |
| Extensions (`extensions`) | id, slot\_id, extended\_by, minutes, reason, created\_at | No | 3 years |
| Gate photos (`gate_photos`) | id, visit\_id, photo\_key, captured\_by, captured\_at, match\_result | Yes: photo | 3 years, then deleted |
| Visit events (`visit_events`) | id, visit\_id, type, from\_status, to\_status, actor\_id, payload (JSONB), created\_at | Indirect | 3 years; append-only |
| Notifications (`notifications`) | id, recipient\_user\_id or recipient\_role, location\_id, type, visit\_id, slot\_id, read\_at | No | 90 days |
| Feedback (`feedback`) | id, slot\_id, submitted\_by, recommendation, rating, criteria (JSONB), comments, submitted\_at | Yes: assessment | 3 years |
| Feedback templates (`feedback_templates`) | id, name, criteria (JSONB), is\_default | No | Permanent |

An `admin_audit_log` table (actor, entity, action, before, after, created\_at) records configuration changes.

**Data integrity rules enforced in the database**

- No double-booked cabin: `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at) WITH &&)` on active slots.
- One feedback per interviewer per slot: unique index on `feedback (slot_id, submitted_by)`.
- One visit per candidate per day: unique index on `visits (candidate_id, visit_date)` for non-cancelled visits.
- Candidate dedupe: unique index on `candidates (email, phone)`.
- Status columns restricted to the allowed values by `CHECK` constraints; transitions validated in the service layer.
- `version` on slots increments on every extension so stale timer jobs are ignored.
- Indexes: `visits (location_id, visit_date, status)`, `interview_slots (room_id, start_at)`, `interview_slots (status, end_at)`, `visit_events (visit_id, created_at)`.

**Data migration**: none. IVMS starts with an empty database; Admin seeds the location, 5 cabins, users and the default feedback template.

## 11. Interfaces

A versioned REST API (`/api/v1`) handles every command; Socket.IO pushes the resulting changes; email reaches candidates and interviewers. Each state change has its own action endpoint so the server can validate the transition and log the actor. REST stays the source of truth: a missed socket event is corrected on the next refetch.

**REST API**

| Method | Endpoint | Role | Purpose |
| --- | --- | --- | --- |
| GET | `/auth/google` · `/auth/google/callback` | All | Start Google SSO; exchange the code for a session |
| POST | `/auth/refresh` · `/auth/logout` | All | Rotate tokens; end session |
| GET | `/me` | All | Current user, role, location, server time |
| POST / GET | `/candidates` · `/candidates?search=` | TA | Create (with dedupe) and search candidates |
| POST | `/uploads/presign` | TA, Security | Pre-signed URL for a photo upload |
| POST | `/visits` | TA | Create a visit with one or more slots; sends the invite |
| PATCH | `/visits/:id` | TA | Edit or reschedule (only while Scheduled) |
| POST | `/visits/:id/cancel` | TA | Cancel with reason |
| GET | `/visits?date=&status=&owner=` | TA, Security, Admin | Day list and queue, filtered |
| GET | `/visits/lookup?qr=` | Security | Find a visit by invite QR token |
| POST | `/visits/:id/arrive` | Security | Mark arrived; attach gate photo |
| POST | `/visits/:id/verify` | Security | Approve (check in) or deny with reason |
| POST | `/slots/:id/start` | Security | Send to cabin; start timers |
| POST | `/slots/:id/extend` | TA | Add 15 min (optional reason); returns clash info if any |
| POST | `/slots/:id/reassign` | Security | Move a waiting slot to a free cabin |
| POST | `/slots/:id/end` | Security | End this round |
| POST | `/visits/:id/checkout` | Security | Close the visit (normal or early, with reason) |
| GET | `/rooms/availability?date=` | TA, Security | Free and busy cabins by time |
| GET | `/interviewer/slots?date=` | Interviewer | Own interviews |
| GET / POST / PATCH | `/slots/:id/feedback` | Interviewer, TA, Admin | Read, submit, edit feedback |
| GET / PATCH | `/notifications` · `/notifications/:id/read` | All | Notification centre |
| GET | `/admin/metrics?from=&to=&location=` | Admin | Dashboard aggregates |
| GET | `/admin/events?visitId=` · `/admin/audit` | Admin | Event timeline; admin audit log |
| GET | `/admin/exports/:report.csv` | Admin | CSV exports |
| CRUD | `/admin/users`, `/admin/rooms`, `/admin/locations/:id/settings`, `/admin/feedback-templates` | Admin | Configuration |
| GET | `/health` · `/ready` | System | Liveness and readiness for Docker and the load balancer |

Errors use RFC 9457 problem details (`type`, `title`, `status`, `detail`); invalid transitions return 409, validation errors 422.

**Real-time events (Socket.IO)** — clients join rooms such as `loc:{id}:security`, `loc:{id}:ta`, `user:{id}` and `admin`.

| Event | Sent to | When |
| --- | --- | --- |
| `visit.created` / `visit.updated` | Security, Admin | Any visit change |
| `visit.arrived` | TA owner | Candidate reached the gate |
| `visit.denied` | TA owner, Admin | Security denied entry |
| `slot.warning` | Security, TA owner | Warning lead time before slot end |
| `slot.expired` | Security, TA owner, Admin | Slot end reached and slot not ended |
| `slot.extended` | Security, Admin, interviewers | TA added 15 min; carries the new end time |
| `queue.updated` | Security | A cabin frees up; next candidate highlighted |
| `metrics.tick` | Admin | Throttled dashboard refresh every 10–30 s |

**Email notifications**

| Email | Recipient | Trigger |
| --- | --- | --- |
| Interview invite (with QR, privacy notice) | Candidate | Visit created |
| Updated invite | Candidate | Visit rescheduled |
| Cancellation | Candidate | Visit cancelled |
| Interview assignment | Interviewer | Added to a slot |
| Feedback reminder / overdue | Interviewer | 4 h and 24 h after slot end |

**External systems**: Google Workspace (OIDC sign-in), SMTP or Amazon SES (email), S3-compatible object storage (photos). No ATS/HRMS interface in v1.

## 12. Reporting and admin dashboard

The dashboard answers three questions: what is happening now, are interviews on time, and is the process improving. Live tiles update over the socket; trend charts read a materialised view over `visit_events` refreshed every 5 minutes.

| ID | Widget | Metric | Display | Priority |
| --- | --- | --- | --- | --- |
| RPT-01 | Live now | Expected today, in lobby, in interview, overtime, checked out | Live tiles | Must |
| RPT-02 | Overtime alerts | Slots past end time and minutes over | Live list | Must |
| RPT-03 | On-time start rate | Share of slots started within 5 min of schedule | Trend line | Must |
| RPT-04 | Lobby wait | Median and 90th-percentile minutes from arrival to slot start | Trend line | Must |
| RPT-05 | Overrun | Share of slots extended; count of 15-min extensions | Trend + bar by TA | Must |
| RPT-06 | No-show rate | No-shows ÷ scheduled, by day and by TA owner | Bar | Must |
| RPT-07 | Cabin utilisation | Booked vs actual minutes per cabin per day | Heatmap | Should |
| RPT-08 | Feedback SLA | Share of slots with feedback within 24 h; overdue list by interviewer | Tile + list | Must |
| RPT-09 | Denied entries | Count and reasons | Table | Should |

**Common reporting requirements**

- Filters on every view: date range, location, TA owner, position.
- Every tile drills down to the visit list behind it; every visit opens its event timeline.
- CSV export for each table (visits, slots, extensions, feedback status, denied entries).
- Metric definitions are shown in a tooltip on each widget so numbers are read the same way by everyone.
- Reports never show full ID numbers or photos; candidate names appear only in drill-down lists for Admin.

## 13. Security, privacy and audit

IVMS stores candidate photos, contact details and interview assessments, so it is treated as a personal-data system from day one.

| ID | Area | Requirement |
| --- | --- | --- |
| SPA-01 | Access control | Role-based guards on every endpoint plus location scoping; least privilege by default (new users have no role). |
| SPA-02 | Authentication | Google OIDC limited to the company Workspace domain; no local passwords; MFA inherited from Google Workspace policy. |
| SPA-03 | Sessions | 15-min access tokens; rotating refresh tokens in httpOnly, Secure, SameSite=Strict cookies; CSRF protection on state-changing calls. |
| SPA-04 | Photos | Private bucket; upload and view via pre-signed URLs valid for 5 minutes; resized and EXIF-stripped; server-side encryption. |
| SPA-05 | ID details | Only ID type and last 4 digits are ever captured or stored. |
| SPA-06 | Encryption | TLS 1.2+ everywhere; database, backups and object storage encrypted at rest. |
| SPA-07 | Consent | The invite links to a privacy notice; the candidate confirms it at check-in and the confirmation is logged. |
| SPA-08 | Retention | A scheduled job deletes photos and anonymises candidate details 3 years after the last visit; the run is logged. |
| SPA-09 | Data subject requests | Admin can export or anonymise one candidate's data on request (HR/Legal approved). |
| SPA-10 | Audit | Every state change, extension, denial, feedback edit and admin change is logged with actor, time, before/after; log rows are never edited. |
| SPA-11 | Application security | Helmet headers, strict CORS allow-list, rate limits on auth and QR lookup, Zod validation on every input, parameterised queries (Prisma). |
| SPA-12 | Secrets | No secrets in images or the repo; injected at runtime from a secrets manager (AWS Secrets Manager / Azure Key Vault); Docker secrets locally. |
| SPA-13 | Supply chain | Dependency and container-image scanning (npm audit / Trivy) in CI; images run as non-root on minimal base images. |
| SPA-14 | Shared devices | Security desk screens lock on idle and hide photos when locked. |

## 14. Deployment and environments (Docker)

Every runtime component ships as a Docker image built once in CI and promoted unchanged from dev to staging to production; only configuration and secrets differ per environment.

**Containers**

| Service | Image | Role | Local (Docker Compose) | Production |
| --- | --- | --- | --- | --- |
| `web` | Multi-stage: Node 22 build → nginx:alpine | Serves the React build, SPA routing, security headers | Port 5173 (Vite dev) or 8080 | 2 replicas behind the load balancer |
| `api` | Node 22 alpine, non-root | REST API + Socket.IO gateway | Port 3000 | 2+ replicas, sticky sessions for WebSocket |
| `worker` | Same codebase as `api`, worker entrypoint | BullMQ: slot timers, sweeper, emails, reminders, retention | 1 replica | 1–2 replicas |
| `migrate` | Same image as `api` | Runs `prisma migrate deploy` before the API starts | One-off | One-off job per release |
| `postgres` | postgres:16 | Database | Container with named volume | Managed PostgreSQL with PITR |
| `redis` | redis:7 | Queues, socket adapter | Container | Managed Redis with persistence |
| `minio` | minio/minio | S3-compatible photo storage | Container | AWS S3 / Azure Blob |
| `mailpit` | axllent/mailpit | Catches outgoing email | Container (UI on 8025) | Replaced by SMTP / SES |

**Environments**

| Environment | Purpose | Data | Deployed by |
| --- | --- | --- | --- |
| Local | Developer machines via `docker compose up` | Seed data | Developer |
| Dev | Integration of merged work | Seed data | Auto on merge to `main` |
| Staging | UAT and release candidate; production-like | Anonymised test data | Auto after dev passes |
| Production | Live use | Real data | Tagged release + manual approval |

**Deployment requirements**

- DEP-01: `docker compose up` shall start a complete working stack locally with seed data in under 5 minutes.
- DEP-02: Every pull request runs lint, type-check, unit and API tests, a Prisma migration check, image build, image scan and a Playwright smoke test.
- DEP-03: Containers expose `/health` and `/ready`; orchestration restarts unhealthy containers.
- DEP-04: Configuration via environment variables (12-factor); secrets from the secrets manager, never baked into images.
- DEP-05: Hosting on a managed container service (Azure Container Apps, AWS ECS Fargate or equivalent); Kubernetes only if later scale needs it.
- DEP-06: Zero-downtime rolling deploys; database migrations are backward compatible for one release.
- DEP-07: Daily database snapshots plus point-in-time recovery; versioning on the photo bucket; a restore rehearsal before go-live.
- DEP-08: Monitoring alerts when the expiry queue backs up, the sweeper finds missed expiries, or any health check fails.

## 15. Assumptions, constraints, dependencies and risks

Two timing values are still assumptions; everything else in this BRD rests on stakeholder decisions confirmed on 8 Dec 2026.

**Assumptions**

| ID | Assumption | Owner to confirm |
| --- | --- | --- |
| A-01 | Check-in opens 30 min before the first slot (configurable). | Security lead |
| A-02 | A visit becomes No-show 20 min after the first slot start (configurable). | TA lead |
| A-03 | The office time zone is Asia/Kolkata. | Admin |
| A-04 | The security desk has a webcam, a stable network connection and a dedicated screen that stays on all day. | Facilities |
| A-05 | Every interviewer has a company Google account. | IT |
| A-06 | Candidates bring a government photo ID to the gate. | TA (stated in invite) |
| A-07 | The company provides SMTP or SES credentials and a sending domain with SPF/DKIM. | IT |

**Constraints**

- Technology fixed for v1: React + shadcn/ui, Node.js (NestJS), PostgreSQL, Docker.
- Sign-in only through Google SSO; no external user accounts.
- Email is the only candidate channel; no SMS.
- Full ID numbers must never be stored.
- One office, 5 cabins at launch.

**Dependencies**

- Google Workspace admin to register the OAuth client and allowed domain.
- Cloud account, container registry and secrets manager provisioned by IT.
- HR/Legal approval of the privacy notice text and retention policy before go-live.
- Desk hardware (camera, optional USB QR scanner) installed before UAT.

**Risks**

| ID | Risk | Impact | Likelihood | Mitigation |
| --- | --- | --- | --- | --- |
| R-01 | An expiry alert is missed (worker down, Redis restart) | High | Low | Delayed jobs + 1-minute sweeper + monitoring on queue lag |
| R-02 | Security staff find the console slow at peak drive days | High | Medium | Usability tests with guards; QR scan path under 2 min; keyboard shortcuts |
| R-03 | Personal-data breach of photos | High | Low | Private bucket, short pre-signed URLs, encryption, pen test, retention job |
| R-04 | Extensions clash with the next booking and cause cascading delays | Medium | Medium | Clash check on extend; offer a free cabin; show delay on queue cards |
| R-05 | Interviewers ignore feedback requests | Medium | Medium | Reminders at 4 h and 24 h; overdue list on the dashboard |
| R-06 | Low adoption by TA (keeps using spreadsheets) | Medium | Medium | Fast scheduling form, training, sponsor mandate after go-live |
| R-07 | Email invites land in spam | Medium | Medium | SPF/DKIM/DMARC on the sending domain; deliverability test in staging |
| R-08 | Scope creep (ATS, kiosk, multi-office) delays v1 | Medium | Medium | Change control against this BRD; backlog for later phases |

## 16. Acceptance criteria and UAT scenarios

v1 is accepted when all Must requirements pass the UAT scenarios below in staging, the NFR targets in section 8 are met, and the pen test has no open High or Critical findings.

| ID | Scenario | Expected result | Covers |
| --- | --- | --- | --- |
| UAT-01 | A new staff member signs in with Google for the first time | Sees "waiting for access"; after Admin assigns TA, sees the TA home | AUTH-01–03 |
| UAT-02 | A personal Gmail account tries to sign in | Rejected with a clear message; attempt logged | AUTH-01, AUTH-07 |
| UAT-03 | TA schedules a candidate with 2 rounds in 2 cabins | Visit created; candidate receives an invite with QR; interviewers receive assignment emails | VIS-01–05, INV-01 |
| UAT-04 | TA books a cabin already taken at that time | Conflict shown while typing; save blocked by API and database | VIS-03 |
| UAT-05 | TA reschedules a visit | New invite sent; the old QR is rejected at the gate | VIS-07, INV-03 |
| UAT-06 | Candidate arrives 45 min early | Warning shown; check-in needs an override reason | SEC-04 |
| UAT-07 | Security scans the QR, captures a photo, approves | Visit moves to Checked in; TA owner notified within 2 s | SEC-03–07, SEC-09 |
| UAT-08 | Security denies entry for photo mismatch | Visit becomes Denied with reason; TA owner alerted; cannot be checked in again | SEC-08, BR-07 |
| UAT-09 | Security sends the candidate to the cabin; all browsers closed | Warning at end − 10 min and expiry at end time still fire; shown on next sign-in | SLT-01–04 |
| UAT-10 | TA extends an overtime slot twice | End time moves by 30 min; Security sees the new end time; 2 extension rows recorded; no stale expiry fires | SLT-05, SLT-07 |
| UAT-11 | TA extends into the next booking of the cabin | Clash warning with a free-cabin option; next candidate shows "delayed by 15 min" if TA delays | SLT-06, QUE-03 |
| UAT-12 | Security ends round 1 of a 2-round visit | Cabin freed; queue highlights the next candidate; visit waits for round 2 | SLT-08, QUE-01 |
| UAT-13 | Redis is restarted while a slot is running | Sweeper raises the expiry within 60 s of end time | SLT-10, NFR-05 |
| UAT-14 | Candidate does not arrive | Visit becomes No-show 20 min after first slot start; TA notified | VIS-10 |
| UAT-15 | Security checks out after the last round | Visit closed with check-out time; dashboard counts update | CHK-01, RPT-01 |
| UAT-16 | Interviewer submits feedback | Saved once per interviewer; second submit rejected; TA owner can read it | FBK-02–04, FBK-07 |
| UAT-17 | Interviewer does not submit feedback | Reminder at 4 h; overdue at 24 h shown on dashboard | FBK-06, RPT-08 |
| UAT-18 | Drive day with 50 visits | Board stays responsive; search finds a candidate in under 2 s | SEC-02, NFR-01 |
| UAT-19 | Admin changes the grace period to 30 min | Applies to new visits; change recorded in the audit log | ADM-03, ADM-06 |
| UAT-20 | Retention job runs on a 3-year-old visit (test clock) | Photos deleted, candidate anonymised, event log keeps non-personal entries | SPA-08, BR-12 |
| UAT-21 | Fresh clone, `docker compose up` | Full stack runs locally with seed data in under 5 min | DEP-01 |

## 17. Delivery roadmap and sign-off

The plan runs about 13 weeks to go-live, with a working end-to-end MVP (TA → security → timed slot → check-out) demoed after week 9. Durations are estimates to refine at design sign-off.

```mermaid
gantt
    title MVP demo after week 9, go-live after week 13
    dateFormat  X
    axisFormat  W%s
    section Phases
    1 Foundations - SSO, Docker, CI, shadcn theme      :p1, 0, 2
    2 Scheduling + check-in - visits, invites, QR      :p2, 2, 5
    3 Slot engine + queue - timers, alerts, +15 min    :p3, 5, 8
    4 Check-out + end-to-end MVP                       :crit, p4, 8, 9
    5 Feedback + dashboard - KPIs, settings            :p5, 9, 11
    6 UAT + go-live - UAT, pen test, launch            :p6, 11, 13
    section Gates
    G1 Design sign-off (BRD + UI approved)             :milestone, 2, 0
    G2 MVP demo (TA to security to check-out)          :milestone, crit, 9, 0
    G3 Go-live (UAT + pen test pass)                   :milestone, 13, 0
```

The slot engine (phase 3) is built on a working check-in flow, because timers are only testable once real visits move through the states. Later phases: ATS/HRMS integration, SMS invites, more offices and a self-check-in kiosk.

**Sign-off**

| Approver | Signs off on | Decision |
| --- | --- | --- |
| Business sponsor | Scope, objectives, roadmap |  |
| TA lead | Scheduling, extension and feedback requirements |  |
| Security / Facilities lead | Gate, queue and alert requirements |  |
| HR / Legal | Privacy notice, retention, data handling |  |
| IT / InfoSec | Architecture, SSO, hosting, security controls |  |
| Engineering lead | Feasibility, estimates, technology stack |  |

## 18. Glossary

| Term | Meaning |
| --- | --- |
| ATS / HRMS | Applicant tracking / HR management system; integration is a later phase |
| BullMQ | Node.js job queue on Redis, used for delayed slot timers |
| Cabin | A physical interview room; 5 at launch |
| Drive day | A weekend hiring drive with up to 50 candidates |
| Extension | A 15-minute addition to a running slot, made by TA |
| Gate photo | Live photo of the candidate captured by Security at arrival |
| Grace period | Minutes after first slot start before a visit becomes No-show |
| OIDC | OpenID Connect, the protocol behind Google SSO |
| Overtime | A slot past its end time that has not been ended or extended |
| Pre-signed URL | A short-lived link that lets the browser upload or view one photo directly in storage |
| Reference photo | Candidate photo uploaded by TA when scheduling, used for the identity match |
| shadcn/ui | A React component collection built on Radix UI and Tailwind CSS, copied into the codebase |
| Slot / round | One interview session with one panel in one cabin; a visit has one or more |
| Sweeper | A job that runs every minute and raises any missed expiry |
| TA | Talent Acquisition team |
| Visit | One candidate's presence at the office on one day, from scheduling to check-out |
| Visit event | An append-only record of one state change, used for audit and reporting |
