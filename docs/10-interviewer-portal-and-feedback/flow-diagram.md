# 10 Interviewer Portal and Feedback — Flow

## What this module is
This module gives interviewers their own part of the app. In v1 interviewers sign in themselves, which is a confirmed decision. They see their interviews, get a list of feedback they still owe, and submit a scorecard built from the template that Admin manages. The module owns the `feedback` and `feedback_templates` tables, the `GET /interviewer/slots`, `/slots/:id/feedback` and `/admin/feedback-templates` endpoints, the one-feedback-per-interviewer-per-slot rule, the 24-hour edit lock, the feedback reminder and overdue jobs, and the rules for who can read feedback. It does NOT own sign-in or role assignment (see 02-authentication-and-access-control), slot start and end (see 07-time-slot-engine-and-extensions), the interviewer assignment email (raised by 05-visit-scheduling-and-invitations), email and socket delivery (see 09-notifications-and-real-time), or the Feedback SLA widget and overdue list on the dashboard (see 12-reporting-and-admin-dashboard).

## Actors
- Interviewer (sees own slots; submits and edits own feedback)
- TA owner (reads all feedback for their visits)
- Admin (reads all feedback; manages feedback templates)
- Security (indirect: starting and ending a slot makes feedback pending; cannot read feedback)
- System: NestJS API, BullMQ worker (reminder and overdue jobs), PostgreSQL, email via 09

## Main flow
```mermaid
flowchart TD
    A0["Admin marks a default template via /admin/feedback-templates"] --> I
    A["Interviewer signs in with Google SSO"] --> B{"Role is Interviewer?"}
    B -->|No| B1["Other role home or waiting-for-access page (02)"]
    B -->|Yes| C["My interviews: GET /interviewer/slots?date="]
    C --> D["Security starts the slot (07)"]
    D --> E["Security ends the slot (07)"]
    E --> F["Feedback pending for each interviewer on the slot"]
    F --> G["Schedule reminder at end + 4 h and overdue at end + 24 h"]
    F --> H["Interviewer opens the slot from the pending list"]
    H --> I["Scorecard built from the default template"]
    I --> J["POST /slots/:id/feedback"]
    J --> K{"Assigned to this slot and slot started?"}
    K -->|"Not assigned"| K1["403 Forbidden, logged"]
    K -->|"Not started"| K2["409 Conflict"]
    K -->|Yes| L{"Already submitted by this interviewer?"}
    L -->|Yes| L1["409 Conflict (unique slot_id, submitted_by)"]
    L -->|No| M{"Valid against the template?"}
    M -->|No| M1["422 validation error"]
    M -->|Yes| N["Save feedback, write event, remove from pending"]
    N --> O["TA owner and Admin can read it; panel peers' feedback now visible to this interviewer"]
    N --> P{"Edit within 24 h of submission?"}
    P -->|Yes| Q["PATCH /slots/:id/feedback; before and after logged"]
    P -->|No| R["Locked: 409"]
    G --> S{"Feedback submitted when the job fires?"}
    S -->|Yes| T["Job does nothing"]
    S -->|"No, 4 h job"| U["Reminder email via 09"]
    S -->|"No, 24 h job"| V["Overdue email via 09; slot flagged overdue for 12"]
```

## Alternate and exception flows
1. **Wrong role.** TA, Security or Admin calling `POST` or `PATCH /slots/:id/feedback` gets 403. Interviewer, TA and Security calling `/admin/feedback-templates` get 403. All denials are logged (AUTH-07).
2. **Out-of-scope read.** An interviewer asking for a slot they are not on, or a TA asking for feedback on a visit they do not own, gets 403. Security reading any feedback gets 403.
3. **Slot never started.** If the visit was a No-show, Cancelled or Denied, or a remaining slot was cancelled by early check-out (CHK-02), no feedback becomes pending and submission returns 409 (BR-09).
4. **Early check-out mid-slot.** If the running slot ends through early check-out (CHK-02), it counts as ended and feedback becomes pending for its interviewers.
5. **Duplicate submit race.** Two submissions arrive at once, for example from a double click or two tabs. The unique index on `feedback (slot_id, submitted_by)` lets only one through. The other gets 409.
6. **Edit after lock.** A `PATCH` more than 24 h after `submitted_at` returns 409 and nothing changes.
7. **Peer feedback before own submission.** An interviewer reading `/slots/:id/feedback` before submitting sees no other panel members' feedback (FBK-08).
8. **No default template.** The API never lets the last default template be removed or unmarked, so a form can always be built.
9. **Interviewer deactivated.** Reminder jobs for a deactivated interviewer send no email. The slot still counts as missing feedback in reporting.

## State transitions touched
None for visit or slot status. This module reads the slot status, `actual_start_at` and `actual_end_at` that 07-time-slot-engine-and-extensions sets. It also tracks a feedback state for each interviewer and slot: Not due → Pending (slot ended) → Submitted (editable for 24 h) → Locked. Pending becomes Overdue 24 h after slot end if nothing has been submitted.

## Dependencies
- **Called by:** 07-time-slot-engine-and-extensions (slot end makes feedback pending and schedules reminders), 08-lobby-queue-and-check-out (early check-out ends or cancels slots), 12-reporting-and-admin-dashboard (reads feedback and the overdue state for RPT-08 and the CSV export), 11-administration-settings-and-data-retention (reminder and overdue settings for each location; retention anonymises feedback after 3 years).
- **Calls:** 02-authentication-and-access-control (role guard, location scoping, recent sign-in for admin changes), 09-notifications-and-real-time (reminder and overdue emails), 03-visit-lifecycle-and-audit-trail (feedback submit and edit events in `visit_events`; template changes in `admin_audit_log`), 04-candidate-management (candidate name and pre-signed photo URL on My interviews).
- **Owns tables:** `feedback` (id, slot_id, submitted_by, recommendation, rating, criteria jsonb, comments, submitted_at; unique index on `(slot_id, submitted_by)`), `feedback_templates` (id, name, criteria jsonb, is_default).
- **Owns APIs:** `GET /interviewer/slots?date=`, `GET / POST / PATCH /slots/:id/feedback`, CRUD `/admin/feedback-templates`.
- **Owns jobs:** BullMQ `feedback-reminder` (slot end + 4 h) and `feedback-overdue` (slot end + 24 h). Both times can be set per location (1–72 h).
- **Reads:** `interview_slots` (interviewer_ids, status, actual_start_at, actual_end_at), `visits` (ta_owner_id, position_title), `rooms`.

## BRD references
FBK-01, FBK-02, FBK-03, FBK-04, FBK-05, FBK-06, FBK-07, FBK-08, ADM-04, ADM-06, BR-09, AUTH-03, AUTH-07, SPA-10, NFR-12, NTF-03, UAT-16, UAT-17, R-05, BO-5

## Open questions
1. **Peer feedback visibility.** The §3 role matrix says Interviewers see "Own submissions" only. FBK-08 says an interviewer can see the rest of the panel's feedback for a slot once they have submitted their own. This doc follows FBK-08. Please confirm.
2. **When feedback can be submitted.** BR-09 allows submission once the slot has started, but FBK-02 only makes feedback pending when the slot ends. This doc accepts submissions from `actual_start_at` and lists the slot as pending from slot end. Please confirm.
3. **Which template a submission used.** `feedback` has no `template_id`, so feedback can't be read correctly once its template changes. Proposal: add `template_id` and store a copy of the criteria with each submission.
4. **Rating scale.** ADM-04 lets Admin set a template "scale", but FBK-03 fixes the overall rating at 1–5. Does the template scale apply only to per-criterion scores?
5. **Deleting templates.** Can a template that has been used be deleted? Proposal: archive it instead of deleting, and always keep exactly one default.
6. **Pending-feedback endpoint.** §11 has no endpoint for the pending list. Proposal: a `feedbackStatus=pending` filter on `GET /interviewer/slots`, or `GET /interviewer/feedback/pending`.
7. **When the edit lock starts.** FBK-05 says 24 hours but not from when. This doc counts from `submitted_at`.
8. **Live updates to interviewers.** §11 sends `slot.extended` to interviewers and QUE-04 notifies them of cabin moves, but the §3 matrix says interviewers get no extension alerts. If they do get them, My interviews should update live. See 09 Open questions.
9. **Interviewer location.** AUTH-03 gives each user one location. Should an interviewer only see slots at that location, or every slot they are assigned to?
