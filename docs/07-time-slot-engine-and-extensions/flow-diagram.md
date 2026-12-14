# 07 Time-Slot Engine and Extensions — Flow

## What this module is

This module runs the clock on each interview round (slot). It owns starting a slot ("Send to cabin"), the server-side BullMQ `slot-warning` and `slot-expire` jobs, moving a slot to Overtime at its end time, the one-minute safety-net sweeper, TA extensions in 15-minute steps with the cabin clash check, and ending a round. The server clock is the only clock: every countdown is drawn from the slot's `end_at` and the server time offset, and every slot command is guarded by the slot `version`. It does not own the lobby queue ranking, cabin reassignment, "delayed by N min" cards or check-out (see 08-lobby-queue-and-check-out). Toast, sound and notification-centre delivery belong to 09-notifications-and-real-time, the visit state machine and event log to 03-visit-lifecycle-and-audit-trail, and pending feedback after a slot ends to 10-interviewer-portal-and-feedback.

## Actors

- Security: starts a slot ("Send to cabin"), receives warning, expiry and extension alerts, ends a round from the Alerts panel ("End slot").
- TA (owner of the visit): watches live countdowns on Running interviews, gets warning and expiry alerts, extends by +15 min (also from the expiry toast), resolves cabin clashes.
- Admin: receives expiry alerts; sees overtime on the dashboard.
- Interviewers: assigned to the slot; see `slot.extended` per §11 (see Open questions).
- API (NestJS): validates transitions and version, writes `interview_slots`, `extensions`, `visit_events`, schedules and removes jobs.
- Worker (BullMQ): runs `slot-warning` and `slot-expire` jobs and the one-minute sweeper.
- Redis: holds the delayed jobs and the Socket.IO adapter.
- PostgreSQL: source of truth for slot status, `end_at` and `version`.
- Socket.IO gateway: pushes `slot.warning`, `slot.expired`, `slot.extended` to rooms `loc:{id}:security`, `user:{id}`, `admin`.

## Main flow

```mermaid
flowchart TD
    A["Visit is Checked in, slot is waiting"] --> B["Security clicks Send to cabin: POST /slots/:id/start"]
    B --> C{"Role Security, same location, visit Checked in, cabin free, version matches?"}
    C -->|"No"| C1["Reject: 403 or 409, nothing changes"]
    C -->|"Yes"| D["Set actual_start_at, slot IN_INTERVIEW, visit In interview, write visit_events"]
    D --> E["Schedule BullMQ jobs warn:{slotId}:v{n} at end_at minus lead time and expire:{slotId}:v{n} at end_at"]
    E --> F["Countdown shown from end_at and server time offset"]
    F --> G["slot-warning job fires"]
    G --> G1{"Job version equals slot version and slot still IN_INTERVIEW?"}
    G1 -->|"No"| G2["Ignore stale job"]
    G1 -->|"Yes"| G3["Emit slot.warning to Security and TA owner, card turns amber"]
    G3 --> H{"Security ended the round before end_at?"}
    H -->|"Yes"| P["POST /slots/:id/end"]
    H -->|"No"| I["slot-expire job fires at end_at, or sweeper within 60 s"]
    I --> I1{"Job version equals slot version and slot still IN_INTERVIEW?"}
    I1 -->|"No"| G2
    I1 -->|"Yes"| J["Slot OVERTIME, visit Overtime, write visit_events and notifications, emit slot.expired with pinned alert and sound"]
    J --> K{"TA clicks +15 min?"}
    K -->|"No"| P
    K -->|"Yes"| L["POST /slots/:id/extend with version and optional reason"]
    L --> M{"Cabin booked by next slot inside new end time?"}
    M -->|"Yes"| M1["Return clash info: next slot, free cabins"]
    M1 --> M2{"TA picks free cabin for next candidate or delays next candidate?"}
    M2 --> N
    M -->|"No"| N["end_at plus 15 min, version plus 1, insert extensions row, slot IN_INTERVIEW"]
    N --> O["Remove old jobs, schedule new warn and expire jobs for new version, emit slot.extended with new end time"]
    O --> F
    P --> Q["Set actual_end_at, slot ENDED, version plus 1, remove jobs, free cabin"]
    Q --> R{"More rounds left in the visit?"}
    R -->|"Yes"| S["Visit back to Checked in, waits for next round"]
    R -->|"No"| T["Visit ready for check-out, see 08-lobby-queue-and-check-out"]
    S --> U["Emit queue.updated so the queue highlights the next candidate"]
    T --> U
```

## Alternate and exception flows

Timer and job interplay, including an extension and the sweeper fallback:

```mermaid
sequenceDiagram
    participant Sec as Security
    participant TA as TA owner
    participant API as API NestJS
    participant DB as PostgreSQL
    participant Q as BullMQ Redis
    participant W as Worker
    participant IO as Socket.IO
    Sec->>API: POST /slots/:id/start with version 1
    API->>DB: slot IN_INTERVIEW, actual_start_at, version 2, visit_events row
    API->>Q: add warn:slotId:v2 and expire:slotId:v2 as delayed jobs
    API-->>Sec: 200 with end_at and serverTime
    Q->>W: warn:slotId:v2 due at end_at minus lead time
    W->>DB: load slot, version 2 matches
    W->>IO: slot.warning to Security and TA owner
    TA->>API: POST /slots/:id/extend with version 2
    API->>DB: check next booking for the cabin
    API->>DB: end_at plus 15, version 3, extensions row, visit_events row
    API->>Q: remove v2 jobs, add warn:slotId:v3 and expire:slotId:v3
    API->>IO: slot.extended with new end_at
    Q->>W: a v2 job that was already running or not removed
    W->>DB: load slot, version is 3 so exit without action
    Q->>W: expire:slotId:v3 due at new end_at
    W->>DB: conditional update to OVERTIME where version 3 and IN_INTERVIEW
    W->>DB: visit_events and notifications rows
    W->>IO: slot.expired to Security, TA owner, Admin
    Note over Q,W: If Redis lost the job, the sweeper runs every minute
    W->>DB: sweeper finds IN_INTERVIEW slots with end_at before now
    W->>DB: same conditional update, so only one OVERTIME transition
    W->>IO: slot.expired, plus missed-expiry metric for monitoring
```

Exception paths:

1. Wrong role: Security calling `/extend`, or TA, Interviewer or Admin calling `/start` or `/end`, gets 403 and the attempt is logged (BR-05, AUTH-07).
2. Out of location: a Security or TA user from another location gets 403.
3. Invalid transition: starting a slot whose visit is not Checked in, starting a slot already started, extending a slot that is not In interview or Overtime, or ending a slot already ended returns 409.
4. Cabin still occupied: starting a slot while another slot in the same cabin is In interview or Overtime returns 409 (BR-03).
5. Stale version: any start, extend or end sent with an old `version` returns 409; the client refetches and shows the current end time. Two TAs clicking +15 at once produce one extension, not two.
6. Cabin clash on extend: no change is saved until TA picks a resolution; the response carries the next slot and the free cabins.
7. Stale timer job: a `slot-warning` or `slot-expire` job whose version no longer matches, or whose slot is no longer In interview, exits without side effects.
8. Redis restart or lost job: the sweeper raises the expiry within 60 s of `end_at` and records a missed-expiry metric; monitoring alerts on it (DEP-08).
9. No screen open: jobs still fire; `notifications` rows are stored and shown on next sign-in (SLT-04).

## State transitions touched

Visit status (§5):

- Checked in → In interview (Security starts slot)
- In interview → Overtime (system, end time reached)
- Overtime → In interview (TA +15 min)
- In interview → Checked in (Security ends a round, more rounds left)
- In interview or Overtime → ready for check-out (Security ends the last round; the move to Checked out is completed in 08-lobby-queue-and-check-out)

Slot status (`interview_slots.status`): SCHEDULED → IN_INTERVIEW → OVERTIME → IN_INTERVIEW (on extend) → ENDED. `version` increments on start, every extension and end.

## Dependencies

- Called by: 06-security-gate-check-in (visit must be Checked in before a slot can start), 08-lobby-queue-and-check-out ("Send in" calls `POST /slots/:id/start`; early check-out ends or cancels slots through this module's timer clean-up).
- Calls: 03-visit-lifecycle-and-audit-trail (transition validation, `visit_events`), 09-notifications-and-real-time (`notifications` rows, socket emit, toast and sound), 10-interviewer-portal-and-feedback (feedback becomes pending when a slot ends), 11-administration-settings-and-data-retention (per-location warning lead time, extension step), 02-authentication-and-access-control (role and location guards), 01-platform-and-deployment (worker, Redis, monitoring).
- Tables owned or written: `interview_slots` (status, `actual_start_at`, `actual_end_at`, `end_at`, `version`), `extensions`; writes to `visit_events`, `notifications`.
- APIs owned: `POST /slots/:id/start`, `POST /slots/:id/extend`, `POST /slots/:id/end`. Uses server time from `GET /me`.
- Jobs owned: `slot-warning` and `slot-expire` delayed jobs (ids `warn:{slotId}:v{n}`, `expire:{slotId}:v{n}`), one-minute sweeper.
- Events emitted: `slot.warning`, `slot.expired`, `slot.extended`; triggers `queue.updated` (owned by 08) on end.
- Data rules: index `interview_slots (status, end_at)` for the sweeper; cabin exclusion constraint on active slots (an ended slot frees the cabin).

## BRD references

SLT-01, SLT-02, SLT-03, SLT-04, SLT-05, SLT-06, SLT-07, SLT-08, SLT-09, SLT-10, SLT-11, BR-03, BR-04, BR-05, BR-11, NFR-03, NFR-05, NFR-15, DEP-08, UAT-09, UAT-10, UAT-11, UAT-12, UAT-13, R-01, R-04, BO-3, BO-4

## Open questions

1. Interviewer and Admin extension alerts: the §3 role matrix says Interviewers get no extension alerts and Admin gets expiry alerts only, but §11 sends `slot.extended` to Security, Admin and interviewers (the plan sends it to Security and Admin only). Which recipients are right?
2. Missing transition: §5 has Overtime → Checked out but no Overtime → Checked in. If an overtime round that is not the last one is ended, the visit should go back to Checked in. Confirm and add the edge.
3. Extension base: UAT-10 implies the new end is the old `end_at` + 15 min. If a slot is more than 15 min into Overtime, one click leaves the end time in the past. Should the slot go straight back to Overtime, or should the extension count from now?
4. "Offer a free cabin" (SLT-06): we read this as moving the next candidate's slot to a free cabin, done by TA inside the extend flow. QUE-04 makes reassignment a Security action. Confirm who may move the next slot.
5. "Delay for the next candidate": does the delay shift only the next slot in that cabin by 15 min, or cascade to later slots in the cabin and to later rounds of the delayed visit (BR-02)? Who is notified of the delay?
6. Late or early start: if Security starts a slot after `start_at`, is `end_at` kept (shorter interview) or reset to actual start + slot length? If less time remains than the warning lead time, does the warning fire at once or not at all? Can a slot start before `start_at`?
7. Which TA can extend: only the TA owner of the visit, or any TA at the location? The role matrix scopes alerts to "own visits" but does not scope the extension.
8. The sweeper (SLT-10) covers missed expiries only. A warning lost in a Redis restart is not recovered. Is that acceptable?
9. Slot status values are not listed in the BRD. This module assumes SCHEDULED, IN_INTERVIEW, OVERTIME, ENDED, CANCELLED.
