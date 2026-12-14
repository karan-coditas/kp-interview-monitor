# 05 Visit Scheduling and Invitations — Flow

## What this module is

This module lets TA create, edit, reschedule and cancel interview visits, each with one or more rounds (slots) that have a cabin, interviewers and a start and end time. It owns cabin double-booking prevention (API check plus the `btree_gist` exclusion constraint), live conflict warnings while TA types, the one-visit-per-candidate-per-day rule, the automatic No-show rule, the TA "My visits" list, and the emails that come out of scheduling: candidate invite (with QR token and privacy-notice link), updated invite, cancellation and interviewer assignment. It does not own candidate records or reference photos (see 04-candidate-management), the visit state machine and event log (see 03-visit-lifecycle-and-audit-trail), what happens at the gate (see 06-security-gate-check-in), or running slots and extensions (see 07-time-slot-engine-and-extensions). Email transport and in-app notification delivery belong to 09-notifications-and-real-time. Candidates are reached by email only; there is no SMS in v1.

## Actors

- TA (creates and manages visits it owns)
- Admin (read-only view of visits)
- Candidate (receives invite, updated invite and cancellation emails)
- Interviewer (receives the assignment email)
- System: API (`/visits`, `/rooms/availability`), worker (BullMQ email jobs and the No-show job), PostgreSQL, email (SMTP / SES; Mailpit locally)

## Main flow

```mermaid
flowchart TD
    Start(["TA opens Schedule visit"]) --> PickCand["Select or create candidate (module 04)"]
    PickCand --> Form["Enter visit date, position title and round 1"]
    Form --> Round["Round: cabin, one or more interviewers, start and end (default length from location)"]
    Round --> Avail["Form calls GET /rooms/availability?date= while typing"]
    Avail --> CabinFree{"Cabin free for that time?"}
    CabinFree -->|No| ShowConflict["Show cabin conflict inline; TA changes cabin or time"]
    ShowConflict --> Round
    CabinFree -->|Yes| IntvCheck{"Interviewer already booked on an overlapping slot?"}
    IntvCheck -->|Yes| WarnIntv["Show warning (does not block)"]
    IntvCheck -->|No| More{"Add another round?"}
    WarnIntv --> More
    More -->|Yes| Round
    More -->|No| Submit["POST /visits"]
    Submit --> Validate{"Valid? rounds do not overlap, slots on visit date, no other visit for candidate that day"}
    Validate -->|No| Err422["422 or 409 problem details shown on form"]
    Err422 --> Form
    Validate -->|Yes| Tx["One transaction: insert visit (Scheduled, new qr_token) and slots numbered by start time"]
    Tx --> DbCheck{"Exclusion constraint passes?"}
    DbCheck -->|No| Err409["409 cabin already booked; form refreshes availability"]
    Err409 --> Round
    DbCheck -->|Yes| Event["Write visit_events row; emit visit.created to Security and Admin"]
    Event --> Jobs["Queue jobs: candidate invite email, interviewer assignment emails, No-show check at first slot start + grace"]
    Jobs --> Invite["Candidate gets invite: date, time, address, position, bring photo ID, QR, privacy-notice link"]
    Jobs --> Assign["Each interviewer gets assignment email"]
    Invite --> Done(["Visit appears in TA My visits and Security board"])
    Assign --> Done
```

## Alternate and exception flows

```mermaid
flowchart TD
    MV["TA opens a visit from My visits"] --> Act{"Action?"}
    Act -->|"Edit or reschedule"| IsSched1{"Status is Scheduled?"}
    IsSched1 -->|No| Conf1["409 invalid transition"]
    IsSched1 -->|Yes| Patch["PATCH /visits/:id with same checks as create"]
    Patch --> TimeChg{"Date or slot times changed?"}
    TimeChg -->|Yes| Resched["Issue new qr_token (old one now invalid); re-plan No-show job; send updated invite"]
    TimeChg -->|No| SaveOnly["Save edit; log before and after values"]
    Resched --> NewIntv{"Interviewers added?"}
    SaveOnly --> NewIntv
    NewIntv -->|Yes| AssignMail["Send assignment email to added interviewers"]
    NewIntv -->|No| Upd["Emit visit.updated"]
    AssignMail --> Upd
    Act -->|Cancel| IsSched2{"Status is Scheduled?"}
    IsSched2 -->|No| Conf2["409 invalid transition"]
    IsSched2 -->|Yes| Reason{"Reason given?"}
    Reason -->|No| V422["422 reason required"]
    Reason -->|Yes| Cancel["Status Cancelled; slots cancelled so cabins are free; No-show job removed"]
    Cancel --> CancelMail["Send cancellation email; emit visit.updated"]
    Timer["Worker: No-show job fires at first slot start + grace (default 20 min)"] --> StillSched{"Visit still Scheduled?"}
    StillSched -->|No| Skip["Exit (arrived, cancelled or rescheduled)"]
    StillSched -->|Yes| NoShow["Status No-show; log event; notify TA owner (module 09)"]
    MailFail["Email job fails after retries"] --> LogFail["Log failure; show delivery failed on the visit for TA"]
```

1. Cabin taken by another TA between the availability check and save: the exclusion constraint rejects the insert, the API returns 409 and the form refreshes availability.
2. Edit, reschedule or cancel on a visit that is not Scheduled (Arrived, Checked in, No-show, Cancelled, Denied and so on): 409.
3. Second visit for the same candidate on the same date while a non-cancelled visit exists: 409.
4. Late arrival after No-show: the gate cannot check the candidate in (see 06-security-gate-check-in); TA must act (see Open questions).
5. Email delivery failure: logged and shown on the visit; no retry loop visible to the candidate.

## State transitions touched

- Visit: (new) → Scheduled on create.
- Visit: Scheduled → Scheduled on edit or reschedule (new times, new QR token).
- Visit: Scheduled → Cancelled (TA, with reason).
- Visit: Scheduled → No-show (system, at first slot start + grace period).
- Slots: created in their initial scheduled status; set to cancelled when the visit is cancelled, so they no longer count for the cabin exclusion constraint.

## Dependencies

- Calls 04-candidate-management: candidate lookup and create; reference photo must exist before scheduling.
- Calls 03-visit-lifecycle-and-audit-trail: transition validation and `visit_events` rows for create, edit, reschedule, cancel and No-show.
- Calls 09-notifications-and-real-time: email sending (invite, updated invite, cancellation, interviewer assignment), TA owner No-show notification, `visit.created` and `visit.updated` socket events.
- Reads 11-administration-settings-and-data-retention: per-location default slot length, grace period, time zone, address, active cabins, email templates.
- Read by 06-security-gate-check-in (`qr_token`, slots, cabin, times), 07-time-slot-engine-and-extensions (slots and cabin bookings for clash checks), 10-interviewer-portal-and-feedback (`interviewer_ids`), 12-reporting-and-admin-dashboard (No-show rate, cabin bookings).
- Uses 02-authentication-and-access-control for role and location guards (TA write, Admin read-only).
- Owns tables: `visits` (create/edit/cancel columns, `qr_token`), `interview_slots` (scheduling columns: `visit_id`, `room_id`, `round_no`, `interviewer_ids`, `start_at`, `end_at`).
- Owns constraints: `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at) WITH &&)` on active slots; unique index on `visits (candidate_id, visit_date)` for non-cancelled visits; index `interview_slots (room_id, start_at)`.
- Owns APIs: `POST /visits`, `PATCH /visits/:id`, `POST /visits/:id/cancel`, `GET /visits?date=&status=&owner=` (TA and Admin list use), `GET /rooms/availability?date=`.
- Owns jobs: invite, updated-invite, cancellation and assignment email jobs; No-show job.

## BRD references

VIS-01, VIS-02, VIS-03, VIS-04, VIS-05, VIS-06, VIS-07, VIS-08, VIS-09, VIS-10, INV-01, INV-02, INV-03, INV-04, INV-05, NTF-03 (interviewer assignment), BR-01, BR-02, BR-03, BR-08, BR-11, SPA-07 (privacy-notice link), NFR-10, UAT-03, UAT-04, UAT-05, UAT-14, A-02, A-06, R-06, R-07, BO-1

## Open questions

1. The interviewer assignment email is required by NTF-03, the §11 email table and UAT-03, but no VIS requirement says when it is sent. This doc assumes: on visit create, and on edit only to newly added interviewers. Confirm whether removed interviewers, and interviewers on a cancelled or rescheduled visit, also get an email.
2. BR-08 says a late arrival after No-show needs TA to reschedule, but VIS-07 allows reschedule only while Scheduled, and the unique index on `visits (candidate_id, visit_date)` (non-cancelled) blocks a new visit for the same day. How should TA bring a No-show candidate back the same day? Same question for a Denied visit under BR-07 (see 06-security-gate-check-in).
3. VIS-10 says "not checked in"; the §5 state machine only allows Scheduled → No-show. This doc treats an Arrived (not yet verified) visit as not eligible for No-show. Confirm.
4. Does an edit that does not change date or times (for example position title or interviewers) re-send the invite? VIS-07 only requires it for reschedule.
5. Can a TA edit or cancel a visit owned by another TA in the same location? The §3 matrix scopes TA views to "own visits" but does not say for writes. This doc assumes owner only.
6. VIS-04 interviewer-overlap warnings have no endpoint in §11 (`/rooms/availability` covers cabins only). Confirm whether the warning comes back in the `POST /visits` / `PATCH` response, from an extra query parameter, or a new endpoint.
7. UAT-19 says a changed grace period applies to new visits. Confirm whether the grace value is fixed on the visit at creation, and whether a reschedule picks up the current value.
8. "Active slots" in the exclusion constraint needs an exact status list, agreed with 07-time-slot-engine-and-extensions (early end frees the cabin under SLT-09).
