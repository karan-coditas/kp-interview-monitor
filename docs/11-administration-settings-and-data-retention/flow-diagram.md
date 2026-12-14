# 11 Administration Settings and Data Retention — Flow

## What this module is

This module gives the Admin the Settings screens for the office location (time zone and per-location time rules), the interview cabins (`rooms`), and the record retention period. It owns the §7 configurable settings and their allowed ranges, the initial seed data (one office, 5 cabins), the scheduled retention job that deletes photos and anonymises candidates after 3 years, and Admin-run data subject requests (export or anonymise one candidate). It does not own user and role management (see 02-authentication-and-access-control), feedback templates (see 10-interviewer-portal-and-feedback), the visit explorer, event timeline or the `admin_audit_log` writer (see 03-visit-lifecycle-and-audit-trail), or the dashboard and CSV reports (see 12-reporting-and-admin-dashboard). Other modules read the settings it stores and apply them: check-in window in 06-security-gate-check-in, no-show grace and default slot length in 05-visit-scheduling-and-invitations, warning lead time and extension step in 07-time-slot-engine-and-extensions.

## Actors

- Admin: edits location rules, cabins and retention period; runs data subject requests.
- Worker (BullMQ): runs the scheduled retention job.
- Object storage (S3 / MinIO): holds reference photos and gate photos that the job deletes.
- HR/Legal: approves the retention policy, the privacy notice and each data subject request (outside the system).
- TA, Security, Interviewer: no access to this module; they feel the effect of settings in their own screens.

## Main flow

```mermaid
flowchart TD
    S1(["Admin opens Settings"]) --> R1{"Signed in within last 15 min?"}
    R1 -->|No| R2["Re-authenticate with Google SSO"]
    R2 --> A1
    R1 -->|Yes| A1{"Which settings area?"}
    A1 -->|"Location rules"| L1["Edit time zone, check-in window, grace, warning lead, slot length, end-of-day, reminders, inactivity"]
    A1 -->|Cabins| C1["Create or edit cabin (name, capacity, active)"]
    A1 -->|Retention| T1["Set retention period (1-7 years)"]
    C1 --> C2{"Deactivating a cabin with future bookings?"}
    C2 -->|Yes| C3["Show affected visits and ask Admin to confirm"]
    C3 --> V1
    C2 -->|No| V1
    L1 --> V1{"Values valid and within section 7 ranges?"}
    T1 --> V1
    V1 -->|No| E1["Return 422 problem details; nothing saved"]
    V1 -->|Yes| W1["Save to locations or rooms"]
    W1 --> W2["Write admin_audit_log row with before and after values"]
    W2 --> W3["New values apply to new visits and future jobs"]
    J1(["Retention job fires on schedule (worker)"]) --> J2["Find candidates whose retention period has passed"]
    J2 --> J3{"Any candidates due?"}
    J3 -->|No| J6["Log the run (0 processed) and the next run time"]
    J3 -->|Yes| J4["Delete reference photo and gate photos from object storage"]
    J4 --> J5["Anonymise candidate details; keep visit_events rows"]
    J5 --> J6
```

## Alternate and exception flows

1. Invalid setting value (for example grace 4 min, warning lead 31 min, retention 8 years, unknown IANA zone): API returns 422 with RFC 9457 problem details; no row is changed and no audit row is written.
2. Extension step changed from 15 min: rejected with 422, because the step is fixed at 15 min in v1 (BR-05).
3. Non-Admin calls `/admin/rooms` or `/admin/locations/:id/settings`: 403, attempt logged (AUTH-07).
4. Admin sign-in older than 15 minutes: the change is refused until the Admin signs in again (AUTH-06, enforced by 02-authentication-and-access-control).
5. Cabin deactivation with future bookings: the API returns the affected visits first; the cabin is deactivated only after Admin confirms. Inactive cabins are no longer offered for new bookings.
6. Retention job cannot delete a photo (storage error): the candidate is not marked anonymised; the job retries on the next run and the failure is logged.
7. Retention job runs twice, or overlaps itself: the job is idempotent; already anonymised candidates are skipped.
8. Data subject request: Admin opens one candidate, then either exports the candidate's data or anonymises it now (same steps as J4 and J5 for that candidate), after HR/Legal approval. The action is written to the admin audit log.

## State transitions touched

None for visit or slot statuses. The module moves cabins between active and inactive, and candidate records from identifiable to anonymised (not a visit state).

## Dependencies

- Owns tables: `locations` (time zone and time-rule columns), `rooms`.
- Owns APIs: `CRUD /admin/rooms`, `GET/PATCH /admin/locations/:id/settings`; data subject request endpoints (not yet listed in BRD §11, see Open questions).
- Owns jobs: the retention job in the `worker` container (BullMQ); the seed script for local, dev and first production setup.
- Writes to: `candidates` (anonymise, clear `photo_key`), `gate_photos` (clear `photo_key`), object storage (delete photos).
- Calls: `admin_audit_log` writer in 03-visit-lifecycle-and-audit-trail (ADM-06); role guard and recent sign-in check in 02-authentication-and-access-control.
- Called by: 05-visit-scheduling-and-invitations (default slot length, grace, active cabins, privacy-notice link in invite), 06-security-gate-check-in (check-in window, time zone), 07-time-slot-engine-and-extensions (warning lead time, extension step), 08-lobby-queue-and-check-out (end-of-day time), 10-interviewer-portal-and-feedback (reminder and overdue hours), 02-authentication-and-access-control (inactivity sign-out), 12-reporting-and-admin-dashboard (time zone, cabin list).
- Reads: `visits.visit_date` to work out when a candidate falls due for retention.

## BRD references

ADM-02, ADM-03, ADM-06, ADM-07, §7 configurable settings, BR-05, BR-10, BR-11, BR-12, SPA-04, SPA-07, SPA-08, SPA-09, NFR-09, NFR-17, AUTH-06, AUTH-07, §4 in-scope item 11, §10 `locations`, `rooms`, retention column and data migration note, §11 `/admin/rooms` and `/admin/locations/:id/settings`, A-03, BO-6, §15 HR/Legal dependency and constraint "one office, 5 cabins at launch", DEP-01, UAT-19, UAT-20

## Open questions

1. Retention start date is inconsistent: BR-12 says "3 years from the visit date"; SPA-08 and the §10 `candidates` row say "3 years from/after last visit". With the visit-date rule, a returning candidate would lose the photo needed for a later visit. This doc assumes "last visit" until HR/Legal confirm.
2. Retention scope: the job is defined only for photos and candidate details. §10 also gives retention for `feedback` (assessment, 3 years), `visits`, `interview_slots`, `extensions`, `visit_events` (3 years), `notifications` (90 days) and `users` (employment + 1 year). Confirm whether the job deletes these rows or keeps them for trend reports.
3. UAT-20 says "event log keeps non-personal entries", but BR-10 says event rows are never edited or deleted. Confirm the rule that `visit_events.payload` must never hold personal data, so anonymisation never touches the log.
4. Retention period is listed in §7 as a per-location setting, but ADM-07 reads as one global value. Same for inactivity sign-out: AUTH-05 says per role, §7 says per location. Confirm where these live.
5. The §10 `locations` row lists only time zone, check-in window, grace, warning lead and default slot length. Columns for end-of-day time, feedback reminder/overdue, inactivity and retention need to be added (or a settings table agreed).
6. UAT-19 says a changed grace period "applies to new visits". Confirm whether existing Scheduled visits keep the old value (snapshot at creation) or pick up the new one.
7. Retention run frequency is not defined, but ADM-07 needs a "next run" time. Daily is suggested.
8. Photo bucket versioning (DEP-07) and DB backups/PITR keep copies of deleted photos and pre-anonymisation data. A lifecycle rule for old object versions and backup expiry is needed for the deletion to be real.
9. Data subject requests (SPA-09): no endpoints in §11; export format and content (photos? feedback?) not defined; how HR/Legal approval is recorded is not defined; and whether anonymise is allowed while the candidate has a visit that has not ended.
10. Privacy notice: the BRD does not say where the notice text is hosted or who maintains it (it is not in the §7 settings). HR/Legal must approve it before go-live (§15).
11. Cabin deactivation: what happens to the affected future bookings (TA must move them, or they stay)? Is DELETE on `/admin/rooms` allowed, given cabins are "Permanent" in §10? This doc treats delete as deactivate.
12. First Admin bootstrap: AUTH-02 gives every new user no role, so the seed must create the first Admin somehow (for example from a configured email). Needs agreement with 02-authentication-and-access-control.
13. Changing the time zone shifts the local wall-clock time of already booked slots (times are stored in UTC, BR-11). Confirm this is acceptable or block the change while future visits exist.
