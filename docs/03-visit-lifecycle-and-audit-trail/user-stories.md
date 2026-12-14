# 03 Visit Lifecycle and Audit Trail — User Stories

These stories cover the visit state machine, the shared transition validator, the append-only event log, the admin audit log and the Admin visit explorer.

### US-03-01 Single transition validator for all visit actions
**As a** TA or Security user, **I want** every visit action to be checked against one fixed set of allowed transitions, **so that** a visit can never reach a status the BRD does not allow.
**Priority:** Must
**BRD refs:** §5, BR-04, NFR-15
**Acceptance criteria:**
- Given the 9 statuses in BRD §5 (Scheduled, Arrived, Checked in, Denied, In interview, Overtime, Checked out, No-show, Cancelled), when any module changes a visit status, then it does so only through the shared transition service, which applies the allowed transition table in 03 flow-diagram.md.
- Given a visit in Scheduled, when Security marks it arrived, then it moves to Arrived; when TA cancels with a reason, then it moves to Cancelled; when the grace period (default 20 min after first slot start) passes, then the system moves it to No-show.
- Given a visit in Arrived, when Security approves, then it moves to Checked in; when Security denies with a reason, then it moves to Denied.
- Given a 2-round visit, when Security ends round 1, then the visit returns to Checked in; when Security ends round 2, then it moves to Checked out.
- Given the validator code, when unit tests run, then every allowed and every forbidden (status, action) pair is tested and line coverage is at least 80%.

### US-03-02 Reject invalid transitions with 409
**As a** Security or TA user, **I want** a clear error when I try an action the visit's current status does not allow, **so that** I know why nothing changed and the record stays correct.
**Priority:** Must
**BRD refs:** BR-04, BR-07, BR-08, §11 (errors)
**Acceptance criteria:**
- Given a visit in Scheduled, when Security calls `POST /visits/:id/verify`, then the API returns 409 in RFC 9457 problem-details format (`type`, `title`, `status`, `detail`) naming the current status and the attempted action.
- Given a visit in Denied, Cancelled, No-show or Checked out, when any user tries to arrive, approve, start a slot or check out, then the API returns 409.
- Given a 409, when the database is checked, then `visits.status` is unchanged and no `visit_events` row was written.
- Given two Security screens approve the same Arrived visit at the same time, when both requests reach the API, then exactly one succeeds and the other gets 409.

### US-03-03 Log every status change in visit_events
**As an** Admin, **I want** every visit status change written to an event log with actor and time, **so that** I have a complete audit trail of who did what and when.
**Priority:** Must
**BRD refs:** BO-6, BR-04, NFR-17, SPA-10, §10 visit_events
**Acceptance criteria:**
- Given any allowed transition, when it is applied, then one `visit_events` row is inserted with `visit_id`, `type`, `from_status`, `to_status`, `actor_id`, `payload` (JSONB) and `created_at`, in the same database transaction as the status update.
- Given the event insert fails, when the transaction ends, then the status change is rolled back too.
- Given a deny, cancel or early-arrival override, when the event is written, then the mandatory reason is stored in `payload`.
- Given a full visit journey (create → arrive → approve → start → end → check out), when the events are listed, then there is exactly one event per status change (100% coverage of state changes).

### US-03-04 Log non-status visit actions with before/after values
**As an** Admin, **I want** actions that change a visit without changing its status to be logged with before and after values, **so that** reschedules, extensions and edits are fully traceable.
**Priority:** Must
**BRD refs:** NFR-17, SPA-10, ADM-05, BR-04
**Acceptance criteria:**
- Given a Scheduled visit, when TA reschedules it, then a `visit_events` row of type reschedule is written with `from_status` = `to_status` = Scheduled and the old and new slot times in `payload`.
- Given a slot In interview, when TA extends it by 15 minutes, then an extension event is written with the old and new end time and the optional reason.
- Given gate photo capture, privacy-notice confirmation at check-in, cabin reassignment and feedback edits, when they happen, then each writes an event with actor, time and the changed values.
- Given a non-status action requested in a status where it is not allowed (for example reschedule on an Arrived visit), when the API is called, then it returns 409 and nothing is logged.

### US-03-05 Record system-driven transitions
**As an** Admin, **I want** automatic transitions (No-show, Overtime) to be logged with a system actor, **so that** I can tell user actions from automatic ones in the timeline.
**Priority:** Must
**BRD refs:** BR-04, BR-08, NFR-17, §5
**Acceptance criteria:**
- Given a Scheduled visit not checked in by first slot start + grace (default 20 min), when the No-show job runs, then the visit moves to No-show and the event has a system actor (`actor_id` NULL) and the job name in `payload`.
- Given a slot In interview whose end time is reached, when the expiry job or the 1-minute sweeper runs, then the visit moves to Overtime with a system-actor event.
- Given the visit already moved on (for example it was extended or ended before the job ran), when the job calls the transition service, then the transition is rejected and no event is written.

### US-03-06 Append-only event and audit logs
**As an** HR/Legal stakeholder, **I want** event and audit log rows to be impossible to edit or delete, **so that** the audit trail can be trusted.
**Priority:** Must
**BRD refs:** BR-10, SPA-10, ADM-06
**Acceptance criteria:**
- Given any role, including Admin, when they look for a way to edit or delete a `visit_events` or `admin_audit_log` row, then no API endpoint exists for it.
- Given the application database role, when it runs UPDATE or DELETE on `visit_events` or `admin_audit_log`, then the database rejects the statement.
- Given an event payload, when it is written, then it holds IDs and values, not candidate personal data (name, email, phone, photo), so later anonymisation does not require editing log rows.

### US-03-07 Server time and UTC for all events
**As a** Security user, **I want** all event times to come from the server clock, **so that** timelines and countdowns are consistent across screens.
**Priority:** Must
**BRD refs:** BR-11
**Acceptance criteria:**
- Given any transition request, when the event is written, then `created_at` is set by the server/database in UTC and any client-supplied timestamp is ignored.
- Given a location with time zone Asia/Kolkata, when the timeline is shown, then times are displayed in that location's time zone.

### US-03-08 Status values enforced in the database
**As a** developer, **I want** status columns restricted to allowed values in the database, **so that** no code path can store an unknown status.
**Priority:** Must
**BRD refs:** §10 (status CHECK constraints), BR-01, BR-04
**Acceptance criteria:**
- Given BR-01, when a visit row is written, then `candidate_id`, `location_id`, `ta_owner_id` and `visit_date` are all required (NOT NULL), and each event is tied to exactly one visit.
- Given `visits.status`, when a row is inserted or updated with a value outside the 9 BRD statuses, then the `CHECK` constraint rejects it.
- Given `interview_slots.status`, when a value outside the agreed slot statuses is written, then the `CHECK` constraint rejects it.
- Given the status enums, when front end and API are built, then both use the same enum from `packages/shared`.

### US-03-09 Admin searches any visit
**As an** Admin, **I want** to search any visit by date, status and TA owner, **so that** I can investigate a specific visit.
**Priority:** Must
**BRD refs:** ADM-05, §3 role matrix
**Acceptance criteria:**
- Given visits across dates and statuses, when Admin filters the visit explorer by date, status and TA owner, then matching visits are listed with candidate name, position, date, status and TA owner.
- Given the visit explorer, when Admin opens it, then it is read-only: no create, edit, cancel or transition actions are offered (Admin is read-only on visits).
- Given a TA, Security or Interviewer user, when they open the visit explorer route, then they are blocked (403 from the API, route guard in the UI).

### US-03-10 Admin views a visit's event timeline
**As an** Admin, **I want** to open a visit's full event timeline, **so that** I can see every step with actor, time and before/after values.
**Priority:** Must
**BRD refs:** ADM-05, NFR-17, SPA-10, NFR-01, §11 /admin/events
**Acceptance criteria:**
- Given a visit with events, when Admin calls `GET /admin/events?visitId=`, then all its events are returned ordered by `created_at`, each with type, from/to status, actor name and role (or "System"), time and payload.
- Given the timeline UI, when it renders, then before/after values (for example old and new end time for an extension) and reasons (deny, cancel, override) are shown.
- Given a non-Admin user, when they call `GET /admin/events`, then the API returns 403 and the attempt is logged.
- Given a visit with up to 50 events, when Admin opens the timeline, then the API responds in under 300 ms at the 95th percentile.

### US-03-11 Record every admin change in admin_audit_log
**As an** HR/Legal or IT stakeholder, **I want** every Admin configuration change recorded, **so that** changes to users, roles, cabins and rules are accountable.
**Priority:** Must
**BRD refs:** ADM-06, NFR-17, SPA-10, §10 admin_audit_log
**Acceptance criteria:**
- Given an Admin changes a user's role or location, a cabin, a location setting (for example grace period from 20 to 30 min), a feedback template or the retention period, when the change is saved, then one `admin_audit_log` row is written with actor, entity, action, before, after and `created_at` in the same transaction.
- Given the change is rolled back, when the log is checked, then no audit row exists for it.

### US-03-12 Admin views the admin audit log
**As an** Admin, **I want** to read the admin audit log, **so that** I can check who changed configuration and what changed.
**Priority:** Must
**BRD refs:** ADM-06, SPA-10, §11 /admin/audit
**Acceptance criteria:**
- Given audit rows exist, when Admin calls `GET /admin/audit`, then rows are returned newest first, paged, with actor, entity, action, before, after and time in the location time zone.
- Given UAT-19 (grace period changed to 30 min), when Admin opens the audit log, then that change appears with before 20 and after 30.
- Given a non-Admin user, when they call `GET /admin/audit`, then the API returns 403.
