# 09 Notifications and Real Time — Flow

## What this module is
This module delivers notifications. It takes events that other modules raise and gets them to the right people: Socket.IO pushes to rooms, toasts and alert sounds in the browser, a stored notification centre, and email. It owns the Socket.IO gateway and room membership, the front-end socket provider that turns events into TanStack Query cache updates, the `notifications` table and `/notifications` API, the email queue and SMTP/SES transport, and the optional Teams/Slack webhook. It does NOT decide when an alert is due or who owns a visit. Those triggers belong to the modules that raise them: slot warning, expiry and extension in 07-time-slot-engine-and-extensions; arrival and denial in 06-security-gate-check-in; queue and end-of-day checks in 08-lobby-queue-and-check-out; invites, cancellations, interviewer assignment and no-show in 05-visit-scheduling-and-invitations; feedback reminders in 10-interviewer-portal-and-feedback; and dashboard metrics in 12-reporting-and-admin-dashboard.

## Actors
- Security (desk console that stays open all day; receives alert sounds it cannot mute)
- TA (owner of a visit; receives owner-targeted alerts)
- Admin (admin room; expiry alerts, dashboard ticks)
- Interviewer (personal notifications and emails)
- Candidate (email only)
- System: NestJS API (Socket.IO gateway with Redis adapter), BullMQ worker (timers, email jobs), Redis, PostgreSQL, SMTP / Amazon SES (Mailpit locally), optional Teams/Slack webhook

## Main flow
```mermaid
flowchart TD
    A["Source module commits a state change (e.g. 07 slot expiry, 06 arrival)"] --> B["Notification service: publish(event, payload, recipients)"]
    B --> C{"User-facing alert?"}
    C -->|"Yes (arrived, denied, warning, expired, extended)"| D["Insert notifications rows (unread)"]
    C -->|"No (cache signal: visit.updated, queue.updated, metrics.tick)"| E
    D --> E["Emit via Socket.IO Redis adapter to rooms: loc:{id}:security, loc:{id}:ta, user:{id}, admin"]
    E --> F{"Recipient connected?"}
    F -->|Yes| G["Socket provider updates or invalidates TanStack Query cache"]
    G --> H{"Alert with sound? (warning, expiry, extension)"}
    H -->|Yes| I["Toast plus sound; expiry toast pinned"]
    H -->|No| J["Silent screen update; unread count bumps if stored"]
    I --> K{"Role is Security and alert is overtime?"}
    K -->|Yes| L["Sound always plays; no mute control"]
    K -->|No| M["Sound follows user mute preference"]
    F -->|No| N["Row stays unread"]
    N --> O["Next sign-in: GET /notifications shows unread alerts"]
    O --> P["PATCH /notifications/:id/read"]
    B --> Q{"Email required? (NTF-03 list)"}
    Q -->|Yes| R["Enqueue email job on BullMQ"]
    R --> S["Worker sends via Nodemailer: SMTP or SES (Mailpit in dev)"]
    S --> T{"Sent?"}
    T -->|Yes| U["Done"]
    T -->|"No, retries left"| R
    T -->|"No, retries exhausted"| V["Log failure; show to TA on the visit (INV-04)"]
    B --> W{"slot.expired and webhook enabled? (Could)"}
    W -->|Yes| X["POST to Teams or Slack channel"]
```

## Alternate and exception flows
1. **Socket auth fails.** A handshake with a missing, expired or invalid access token is refused. The client refreshes the token (`/auth/refresh`) and reconnects. A user with no role or a deactivated user is disconnected and joins no rooms.
2. **Client asks to join a room it does not own.** The gateway ignores it. Rooms are assigned only on the server, from the user's role and location (AUTH-07).
3. **Socket drops or an event is missed.** On reconnect the provider refetches all active queries. REST is the source of truth, so the screen ends up correct without replaying events.
4. **API container lost.** Clients reconnect to another API replica (sticky sessions). Events emitted by any API replica or by the worker still reach every replica through the Redis adapter (NFR-05).
5. **Nobody online when an alert fires.** The alert is stored in `notifications` and shown on next sign-in (SLT-04, UAT-09).
6. **Email transport down.** The job retries with backoff. After the last retry the failure is logged and shown to TA on the visit. In-app alerts are not affected.
7. **Webhook endpoint fails.** The failure is logged and the in-app expiry alert still goes out. The webhook is never on the critical path.
8. **Browser blocks audio.** Browsers block sound until the user interacts with the page. The Security console asks for one click when the shift starts so that sounds can play (see Open questions).
9. **User marks another user's notification as read.** Rejected with 403/404; the attempt is logged.

## State transitions touched
None. This module never changes visit or slot status. It only writes `notifications` rows (creates them and sets `read_at`).

## Dependencies
- **Called by:** 05-visit-scheduling-and-invitations (invite, updated invite, cancellation and interviewer assignment emails; no-show notice to the TA owner), 06-security-gate-check-in (`visit.arrived`, `visit.denied`, `visit.updated`), 07-time-slot-engine-and-extensions (`slot.warning`, `slot.expired`, `slot.extended`; raised from the worker), 08-lobby-queue-and-check-out (`queue.updated`, cabin reassignment notices, end-of-day open-visit flag), 10-interviewer-portal-and-feedback (feedback reminder and overdue emails), 12-reporting-and-admin-dashboard (`metrics.tick`), 03-visit-lifecycle-and-audit-trail (`visit.created` / `visit.updated` after each transition).
- **Calls:** 02-authentication-and-access-control (verifies the access token on handshake and reads role and location), 01-platform-and-deployment (Redis, worker container, Mailpit, secrets for SMTP/SES).
- **Owns tables:** `notifications` (id, recipient_user_id or recipient_role, location_id, type, visit_id, slot_id, read_at; kept 90 days).
- **Owns APIs:** `GET /notifications`, `PATCH /notifications/:id/read`.
- **Owns rooms:** `loc:{id}:security`, `loc:{id}:ta`, `user:{id}`, `admin`.
- **Delivers events (sender → rooms):** `visit.created` / `visit.updated` → `loc:{id}:security`, `admin`; `visit.arrived` → TA owner (`user:{id}`); `visit.denied` → TA owner, `admin`; `slot.warning` → `loc:{id}:security`, TA owner; `slot.expired` → `loc:{id}:security`, TA owner, `admin`; `slot.extended` → `loc:{id}:security`, `admin`, slot interviewers (see Open questions); `queue.updated` → `loc:{id}:security`; `metrics.tick` → `admin` (throttled, every 10–30 s).
- **Front end:** `apps/web/src/shared/realtime/` socket provider; Sonner toasts; notification centre component.
- **Worker:** BullMQ `email` queue; Nodemailer over SMTP or Amazon SES; Socket.IO Redis emitter for worker-raised alerts.

## BRD references
NTF-01, NTF-02, NTF-03, NTF-04, NTF-05, NFR-03, NFR-05, QUE-02, SEC-08, SEC-09, SLT-02, SLT-03, SLT-04, SLT-07, VIS-10, CHK-03, QUE-04, INV-04, AUTH-07, SPA-01, SPA-12, DEP-04, A-07, R-01, R-07, RPT-01, BO-7, UAT-03, UAT-07, UAT-08, UAT-09, UAT-10, UAT-17

## Open questions
1. **Extension alerts to interviewers.** The §3 role matrix says Interviewers get no warning, expiry or extension alerts. But §11 sends `slot.extended` to interviewers, and QUE-04 says interviewers are notified when a waiting candidate moves cabin. Which one is right?
2. **Admin and extensions.** The §3 matrix says Admin gets "Expiry only", but §11 sends `slot.extended` to Admin. Should the Admin room get extension events as silent cache signals only, with no toast?
3. **Purpose of `loc:{id}:ta`.** Every TA-bound event in §11 is for the TA owner only, and the matrix limits TA to their own visits. This doc sends owner events to `user:{id}`. Should `loc:{id}:ta` be dropped, or kept only for location-wide signals that carry no candidate data?
4. **No event names for some notices.** §11 has no socket event for the no-show notice to the TA owner (VIS-10), the end-of-day open-visit flag to Security and Admin (CHK-03), or the cabin reassignment notice (QUE-04). Proposed names: `visit.no_show`, `visit.open_at_eod`, `slot.reassigned`.
5. **Read state for role-addressed notifications.** `notifications` has `recipient_role` but only one `read_at`, so it cannot record reads per user. Options: create one row per recipient user, or add a per-user read table.
6. **Where email failures are stored.** INV-04 needs email failures logged and shown on the visit, but §10 has no table for email delivery status. Options: a `visit_events` row of type `email.failed`, or a new `email_log` table.
7. **Mute scope.** NTF-04 only stops Security muting overtime sounds. Can Security mute warning and extension sounds? Can other roles mute everything?
8. **Browser autoplay.** Browsers block audio until the user interacts with the page. Is one click at the start of a shift ("Start shift / enable sound") acceptable on the security desk?
