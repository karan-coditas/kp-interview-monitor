# 08 Lobby Queue and Check-out — Flow

## What this module is

This module manages candidates waiting in the lobby and their exit from the building. It owns the next-candidate ranking that highlights who to "Send in" when a cabin frees up, the `queue.updated` event to every security screen, moving a waiting candidate to another free cabin (`POST /slots/:id/reassign`), the "delayed by N min" label on waiting cards, the cabin-change notifications to the TA owner and interviewers, and normal, early and end-of-day check-out (`POST /visits/:id/checkout`). It does not start, time, extend or end slots, and it does not decide to delay a candidate; those belong to 07-time-slot-engine-and-extensions ("Send in" calls its start endpoint). Gate arrival and approval are in 06-security-gate-check-in, toast and notification delivery in 09-notifications-and-real-time, and dashboard counts in 12-reporting-and-admin-dashboard.

## Actors

- Security: watches the queue board, sends in the highlighted candidate, reassigns a waiting candidate to another free cabin, checks visitors out (normal or early) and collects the common visitor badge.
- TA owner: notified when their candidate is moved to another cabin; sees the check-out on their visit.
- Interviewers: notified when a candidate on their slot is moved to another cabin.
- Admin: receives the end-of-day open-visit flag; sees check-outs on the dashboard.
- API (NestJS): computes the queue, validates reassign and check-out, writes `interview_slots`, `visits`, `visit_events`, `notifications`.
- Worker (BullMQ): runs the end-of-day open-visit check per location.
- Socket.IO gateway: pushes `queue.updated` to `loc:{id}:security` and `visit.updated` to Security and Admin.

## Main flow

```mermaid
flowchart TD
    A["Cabin frees: slot ended in 07 or visit checked out"] --> B["Emit queue.updated to loc security room"]
    B --> C["Queue ranks Checked in candidates by next slot start"]
    C --> D{"Next slot's cabin free now?"}
    D -->|"No"| D1["Card stays waiting, shows delayed by N min if pushed back"]
    D -->|"Yes"| E["Highlight first ranked candidate with Send in button"]
    E --> F{"Security action?"}
    F -->|"Send in"| G["POST /slots/:id/start, handled by 07-time-slot-engine-and-extensions"]
    F -->|"Move to another cabin"| H["POST /slots/:id/reassign with target cabin"]
    H --> H1{"Slot not started and target cabin free for the slot time range?"}
    H1 -->|"No"| H2["Reject: 409, show conflict"]
    H1 -->|"Yes"| H3["Update slot room_id, write visit_events, notify TA owner and interviewers, emit queue.updated"]
    H3 --> C
    G --> I["Interview rounds run and end in 07"]
    I --> J{"Last round ended?"}
    J -->|"No"| C
    J -->|"Yes"| K["Visit ready for check-out"]
    K --> L["Security clicks Check out: POST /visits/:id/checkout"]
    L --> M["Record check_out_at and badge returned, visit Checked out, write visit_events"]
    M --> N["Emit visit.updated and queue.updated, dashboard counts update"]
```

## Alternate and exception flows

```mermaid
flowchart TD
    A["Candidate leaves or interview aborted"] --> B["Security chooses Early check-out"]
    B --> C{"Reason given?"}
    C -->|"No"| C1["Reject: 422"]
    C -->|"Yes"| D["POST /visits/:id/checkout with early flag and reason"]
    D --> E{"A slot is In interview or Overtime?"}
    E -->|"Yes"| F["End that slot and invalidate its timer jobs via 07"]
    E -->|"No"| G["No running slot"]
    F --> H["Cancel remaining SCHEDULED slots and free their cabins"]
    G --> H
    H --> I["Visit Checked out with reason, write visit_events, emit queue.updated"]
    J["End-of-day job at location time, default 21:00"] --> K{"Visits still checked in for today?"}
    K -->|"No"| K1["Nothing to flag"]
    K -->|"Yes"| L["Flag each visit to Security and Admin via notifications"]
```

Exception paths:

1. Wrong role: TA, Interviewer or Admin calling `/slots/:id/reassign` or `/visits/:id/checkout` gets 403 and the attempt is logged.
2. Out of location: a Security user from another location gets 403 and never receives that location's `queue.updated`.
3. Reassign to a busy cabin: the cabin exclusion constraint or API check rejects it with 409; reassigning to an inactive cabin is rejected with 422.
4. Reassign a slot that has already started or ended: 409.
5. Normal check-out while a round is still pending, running or in Overtime: 409; Security must end the round in 07 or use early check-out.
6. Check-out of a visit already Checked out, or in Scheduled, Cancelled, No-show or Denied: 409.
7. Early check-out without a reason: 422.

## State transitions touched

Visit status (§5):

- In interview or Overtime → Checked out (completed by check-out after the last round is ended in 07)
- Checked in, In interview or Overtime → Checked out (early check-out with reason)

Slot status (`interview_slots.status`): SCHEDULED → CANCELLED for remaining rounds on early check-out; a running slot is ended (→ ENDED) through 07. Reassign changes only `room_id`, not status.

## Dependencies

- Called by: 07-time-slot-engine-and-extensions (ending a slot or delaying the next candidate triggers `queue.updated` and the delay label), 12-reporting-and-admin-dashboard (reads check-out times and counts).
- Calls: 07-time-slot-engine-and-extensions ("Send in" → `POST /slots/:id/start`; early check-out ends the running slot and removes its timers), 03-visit-lifecycle-and-audit-trail (transition validation, `visit_events`), 09-notifications-and-real-time (`notifications`, socket emit), 11-administration-settings-and-data-retention (end-of-day time per location), 02-authentication-and-access-control (role and location guards), 06-security-gate-check-in (queue board columns and cards).
- Tables written: `visits` (status, `check_out_at`), `interview_slots` (`room_id` on reassign, status CANCELLED on early check-out), `visit_events`, `notifications`. Reads `rooms`, `interview_slots`, `extensions`.
- APIs owned: `POST /slots/:id/reassign`, `POST /visits/:id/checkout`; queue data served through `GET /visits?date=&status=` and `GET /rooms/availability?date=`.
- Events emitted: `queue.updated` (Security), `visit.updated` (Security, Admin).
- Jobs owned: end-of-day open-visit check per location.

## BRD references

QUE-01, QUE-02, QUE-03, QUE-04, CHK-01, CHK-02, CHK-03, BR-03, BR-04, NFR-03, UAT-11, UAT-12, UAT-15, R-04, RPT-01

## Open questions

1. Interviewer notifications: the §3 role matrix gives Interviewers no alerts, but QUE-04 notifies interviewers when a candidate is moved to another cabin (and §11 sends `slot.extended` to interviewers). Confirm interviewers get cabin-change notifications.
2. Check-out after the last round: SLT-08 and CHK-01 make check-out a separate Security step ("ready for check-out", badge return), but §5 and the plan's step 6 say ending the last round closes the visit. There is no "ready for check-out" status. Should the UI offer one "End and check out" action, or should the visit wait in a separate state?
3. Early check-out from Checked in: CHK-02 allows a candidate to leave while waiting, but §5 has no Checked in → Checked out edge. Add the edge? Can an Arrived (not yet approved) visitor be checked out?
4. Several cabins free at once: highlight the first ranked candidate per free cabin, or only one candidate overall?
5. "Delayed by N min" (QUE-03): only when TA chooses to delay in the extend clash flow, or also live while the cabin's current slot sits in Overtime without an extension? Are the delayed slot's TA owner and interviewers notified?
6. End-of-day flag (CHK-03): which statuses count as "still checked in" (Checked in, In interview, Overtime; Arrived too)? §11 has no event name for it. Is it raised once or repeated until the visit is checked out?
7. Badge return and early check-out reason have no columns in the §10 `visits` table. Store them in the `visit_events` payload, or add columns?
8. Reassign target: "free cabin" is read as free for the slot's whole booked time range (needed by the exclusion constraint), not just free now. Confirm.
