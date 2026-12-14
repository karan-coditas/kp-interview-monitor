# 03 Visit Lifecycle and Audit Trail — Flow

## What this module is
This module owns the visit state machine: the fixed set of visit statuses from BRD §5 and the single transition validator that every other module must call before it changes a visit's status. It writes every transition, and every other recorded visit action, to the append-only `visit_events` log in the same database transaction as the status change. It owns the `admin_audit_log` table and the service other modules call to write admin changes to it. It also provides the Admin visit explorer with its event timeline (`GET /admin/events?visitId=`) and the admin audit log view (`GET /admin/audit`). It does NOT own the business actions that trigger transitions: scheduling, reschedule, cancel and No-show are in 05-visit-scheduling-and-invitations; arrive, approve and deny are in 06-security-gate-check-in; slot start, expiry, extension and end are in 07-time-slot-engine-and-extensions; check-out is in 08-lobby-queue-and-check-out; socket pushes are in 09-notifications-and-real-time.

## Actors
- TA (create, reschedule, cancel visits; extend slots). Each action is a transition request.
- Security (arrive, approve, deny, start slot, end slot, check out). Each action is a transition request.
- System / worker (No-show after grace; Overtime at slot end via the expiry job or sweeper). These are recorded with a system actor.
- Admin (read-only: searches visits, opens event timelines, reads the admin audit log; their own configuration changes are written to `admin_audit_log`).
- Other back-end modules (05, 06, 07, 08, 10, 11), which call the transition service and the audit writers.
- PostgreSQL (`visits.status`, `interview_slots.status`, `visit_events`, `admin_audit_log`).

## Main flow
Write path: a transition request from any module. Read path: Admin opens the visit explorer.

```mermaid
flowchart TD
    W1["Action request from a module (REST endpoint or worker job)"] --> W2{"Role and location allowed?"}
    W2 -- No --> W3["403 problem details; attempt logged (see 02-authentication-and-access-control)"]
    W2 -- Yes --> W4["Begin DB transaction; lock visit row (SELECT ... FOR UPDATE)"]
    W4 --> W5["Read current visit status"]
    W5 --> W6{"Is (current status, action) in the allowed transition table?"}
    W6 -- No --> W7["Rollback; 409 problem details with current status and action"]
    W6 -- Yes --> W8{"Action inputs valid? (e.g. deny reason, cancel reason, override reason)"}
    W8 -- No --> W9["Rollback; 422 validation error"]
    W8 -- Yes --> W10["Resolve target status (e.g. end round with rounds left = Checked in; last round = Checked out)"]
    W10 --> W11["Update visits.status and slot status (CHECK constraints apply)"]
    W11 --> W12["Insert visit_events row: type, from_status, to_status, actor_id, payload, created_at = server time (UTC)"]
    W12 --> W13["Commit"]
    W13 --> W14["Publish domain event after commit"]
    W14 --> W15["09-notifications-and-real-time pushes visit.updated and alerts"]

    R1["Admin opens Visit explorer"] --> R2["Search visits by date, status, TA owner (GET /visits)"]
    R2 --> R3{"Visit found?"}
    R3 -- No --> R4["Empty result; refine filters"]
    R3 -- Yes --> R5["Open visit; GET /admin/events?visitId="]
    R5 --> R6["Timeline ordered by created_at: type, from/to status, actor, time in location time zone, before/after values"]
```

## Alternate and exception flows
1. Invalid transition: the request names an action that is not allowed from the visit's current status (for example approve on a Scheduled visit, start slot on a Denied visit, any action on Checked out / Cancelled / No-show / Denied). The validator returns 409 (RFC 9457 problem details); no status change and no event row are written.
2. Concurrent requests: two users act on the same visit at once (for example two security screens approve). The row lock serialises them; the second request sees the new status and gets 409.
3. Event insert fails: the whole transaction rolls back, so a status never changes without its event row.
4. Non-status actions: reschedule/edit (Scheduled stays Scheduled), extension while In interview, cabin reassignment while Checked in, gate photo capture, privacy-notice confirmation, feedback edit. These pass through the same validator (to confirm the action is allowed in the current status) and write a `visit_events` row with `from_status` = `to_status` and before/after values in `payload`.
5. System transitions: the No-show job and the expiry job/sweeper call the same service with a system actor (`actor_id` NULL, job name in `payload`). If the visit has already moved on (for example it was checked in or extended), the validator returns a conflict and the job exits without writing anything.
6. Attempt to edit or delete a `visit_events` or `admin_audit_log` row (any role, including Admin): no API exists for it, and the database rejects UPDATE/DELETE for the application role.
7. Non-Admin calls `GET /admin/events` or `GET /admin/audit`: 403 and the attempt is logged.
8. Admin configuration change (users, cabins, location rules, feedback templates, retention): the owning module writes one `admin_audit_log` row with actor, entity, action, before and after in the same transaction as the change.

## State transitions touched
This module defines all visit transitions; the action modules only request them. Statuses (BRD §5): Scheduled, Arrived, Checked in, Denied, In interview, Overtime, Checked out, No-show, Cancelled. "Rescheduled" is not a status: per BRD §5 a reschedule keeps the visit in Scheduled with new times and is logged as an event.

```mermaid
stateDiagram-v2
    state "No-show" as NoShow
    state "Checked in" as CheckedIn
    state "In interview" as InInterview
    state "Checked out" as CheckedOut
    [*] --> Scheduled: TA creates visit
    Scheduled --> Scheduled: TA reschedules or edits (event only)
    Scheduled --> Arrived: Security - arrive + gate photo
    Scheduled --> NoShow: System - grace elapsed
    Scheduled --> Cancelled: TA cancels with reason
    Arrived --> CheckedIn: Security - approve
    Arrived --> Denied: Security - deny with reason
    CheckedIn --> InInterview: Security - start slot
    InInterview --> InInterview: TA - +15 min before end (event only)
    InInterview --> CheckedIn: Security - end round (more rounds)
    InInterview --> Overtime: System - end time reached
    Overtime --> InInterview: TA - +15 min
    InInterview --> CheckedOut: Security - end last round
    Overtime --> CheckedOut: Security - end, check out
    NoShow --> [*]
    Cancelled --> [*]
    Denied --> [*]
    CheckedOut --> [*]
```

Allowed transition table (the validator's source of truth; anything not listed returns 409):

| From | Action | To | Actor | Called by |
| --- | --- | --- | --- | --- |
| (none) | CREATE | Scheduled | TA | 05 `POST /visits` |
| Scheduled | RESCHEDULE / EDIT | Scheduled | TA | 05 `PATCH /visits/:id` |
| Scheduled | CANCEL | Cancelled | TA | 05 `POST /visits/:id/cancel` |
| Scheduled | MARK_NO_SHOW | No-show | System | 05 No-show job |
| Scheduled | ARRIVE | Arrived | Security | 06 `POST /visits/:id/arrive` |
| Arrived | APPROVE | Checked in | Security | 06 `POST /visits/:id/verify` |
| Arrived | DENY | Denied | Security | 06 `POST /visits/:id/verify` |
| Checked in | START_SLOT | In interview | Security | 07 `POST /slots/:id/start` |
| In interview | EXTEND | In interview | TA | 07 `POST /slots/:id/extend` |
| In interview | EXPIRE | Overtime | System | 07 expiry job / sweeper |
| Overtime | EXTEND | In interview | TA | 07 `POST /slots/:id/extend` |
| In interview | END_SLOT (rounds left) | Checked in | Security | 07 `POST /slots/:id/end` |
| In interview | END_SLOT (last round) | Checked out | Security | 07 / 08 |
| Overtime | END_AND_CHECK_OUT | Checked out | Security | 07 / 08 |

Slot statuses (`interview_slots.status`) are changed in the same transaction as the visit status they drive (In interview, Overtime, ended).

## Dependencies
- Called by: 05-visit-scheduling-and-invitations, 06-security-gate-check-in, 07-time-slot-engine-and-extensions, 08-lobby-queue-and-check-out (transitions and events); 10-interviewer-portal-and-feedback (feedback edit events, SPA-10); 02-authentication-and-access-control and 11-administration-settings-and-data-retention (admin changes into `admin_audit_log`).
- Calls / publishes to: 09-notifications-and-real-time (domain event after commit, NFR-03 2-second push).
- Read by: 12-reporting-and-admin-dashboard (materialised view over `visit_events`; every drill-down opens this module's timeline); 11-administration-settings-and-data-retention (retention job).
- Uses: 02-authentication-and-access-control (role guards for `/admin/*`, actor identity).
- Owns: the visit status enum and slot status enum (shared from `packages/shared`), `CHECK` constraints on `visits.status` and `interview_slots.status`, the transition validator and transition service, `visit_events` (index `visit_events (visit_id, created_at)`), `admin_audit_log`, `GET /admin/events?visitId=`, `GET /admin/audit`, the Admin visit explorer and timeline screens.

## BRD references
BO-6, §5, BR-01, BR-04, BR-07, BR-08, BR-10, BR-11, ADM-05, ADM-06, SPA-10, NFR-01, NFR-15, NFR-17, AUTH-07, UAT-19, §10 (visit_events, admin_audit_log, status CHECK constraints), §11 (/admin/events, /admin/audit, 409 on invalid transitions)

## Open questions
1. §10 says "Twelve PostgreSQL tables" but also defines `admin_audit_log`, which makes 13.
2. Ending the last round: the §5 diagram goes In interview → Checked out on "end last round", but SLT-08 says the visit is then "ready for check-out" and CHK-01 has Security check out separately (recording check-out time and badge return). Is ending the last round an automatic check-out, or is there a waiting status between `POST /slots/:id/end` and `POST /visits/:id/checkout`?
3. Early check-out (CHK-02, Must) needs Checked in → Checked out and In interview → Checked out with a reason and remaining slots cancelled. §5 does not list Checked in → Checked out, and BR-04 allows only §5 transitions.
4. Overtime on a non-final round: §5 has only Overtime → Checked out. Ending an overtime round with rounds left should probably go Overtime → Checked in, which is not listed.
5. Late arrival after No-show: BR-08 says TA must reschedule, but VIS-07 allows reschedule only while Scheduled and §5 has no exit from No-show. Is No-show → Scheduled allowed for reschedule, or must TA create a new visit?
6. Denied and a new visit the same day: BR-07 requires a new visit by TA, but VIS-06 (unique `visits (candidate_id, visit_date)` for non-cancelled visits) blocks a second visit that day while the Denied one exists.
7. No-show for an Arrived visit: VIS-10 says "not checked in by first slot start + grace". §5 only has Scheduled → No-show. Assumed: the job acts on Scheduled visits only; an Arrived visit waiting for verification is left alone.
8. Visit vs slot status: §5 mixes visit-level and slot-level states (Overtime is a slot condition). The allowed `interview_slots.status` values are not listed in the BRD.
9. The technical plan conflicts with BRD §5 in two places: it says a multi-round visit returns to In interview between rounds (BRD: Checked in), and it treats "rescheduled" as leaving Scheduled (BRD: stays Scheduled). This document follows the BRD.
10. The §3 role matrix gives TA "Dashboard, reports, audit log: own visits", but `/admin/events` and `/admin/audit` are Admin-only in §11. Can TA see the event timeline of their own visits?
11. BR-10 says event rows are never edited or deleted, but §10 retains `visit_events` for 3 years and UAT-20 expects the log to "keep non-personal entries" after anonymisation. Retention belongs to 11-administration-settings-and-data-retention, but this module needs a rule. Assumed: payloads hold IDs, not personal data, so rows need no editing at anonymisation. Whether rows are deleted after 3 years needs a decision.
