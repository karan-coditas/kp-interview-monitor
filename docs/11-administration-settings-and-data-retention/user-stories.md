# 11 Administration Settings and Data Retention — User Stories

Stories for location and cabin configuration, time rules, seed data, retention and data subject requests. §7 business rules and §13 controls have no MoSCoW in the BRD; they are treated as Must here.

### US-11-01 Set the location time zone

**As an** Admin, **I want** to set the office location's name, address and IANA time zone, **so that** every screen shows times in local time while the server stores UTC.
**Priority:** Must
**BRD refs:** ADM-03, BR-11, A-03, §7 (Time zone)
**Acceptance criteria:**
- Given the seeded location, when the Admin opens location settings, then the time zone shows Asia/Kolkata by default.
- Given the Admin enters a valid IANA zone (for example Asia/Kolkata or Europe/London), when they save, then the value is stored and all visit times for that location are displayed in that zone.
- Given the Admin enters a value that is not an IANA zone, when they save, then the API returns 422 and nothing changes.
- Given any successful change, then an `admin_audit_log` row records actor, time, before and after values.

### US-11-02 Configure per-location time rules

**As an** Admin, **I want** to change the check-in window, no-show grace period, warning lead time, default slot length and end-of-day check time, **so that** gate and slot behaviour matches how the office works without a release.
**Priority:** Must
**BRD refs:** ADM-03, §7 configurable settings, SEC-04, VIS-10, SLT-02, VIS-02, CHK-03, A-01, A-02
**Acceptance criteria:**
- Given a new location, then the defaults are: check-in window 30 min, grace 20 min, warning lead 10 min, default slot length 60 min, end-of-day 21:00.
- Given the Admin saves values inside the allowed ranges (check-in window 0–120 min, grace 5–120 min, warning lead 1–30 min, slot length 15–240 min, end-of-day any time), then the values are stored for that location.
- Given any value outside its range, when the Admin saves, then the API returns 422 naming the field and range, and no value is changed.
- Given the extension step, then it is shown as 15 min and read-only; an API request to change it returns 422 (fixed at 15 min in v1, BR-05).

### US-11-03 Configure reminder and sign-out settings

**As an** Admin, **I want** to set the feedback reminder and overdue times and the inactivity sign-out periods, **so that** reminders and session timeouts follow company policy.
**Priority:** Must (AUTH-05 is Must; FBK-06 is Should)
**BRD refs:** §7 configurable settings, AUTH-05, FBK-06
**Acceptance criteria:**
- Given defaults, then feedback reminder is 4 h, overdue is 24 h, security desk inactivity is 12 h and other roles' inactivity is 30 min.
- Given the Admin saves feedback reminder or overdue within 1–72 h, security desk inactivity within 1–12 h, or other roles within 5–240 min, then the values are stored.
- Given a value outside those ranges, then the API returns 422 and nothing changes.

### US-11-04 Settings changes are audited and applied going forward

**As an** Admin, **I want** every settings change logged and applied to new visits, **so that** changes are traceable and do not surprise people mid-visit.
**Priority:** Must
**BRD refs:** ADM-03, ADM-06, NFR-17, UAT-19
**Acceptance criteria:**
- Given grace is 20 min, when the Admin changes it to 30 min, then a visit created after the change becomes No-show 30 min after its first slot start.
- Given the same change, then `admin_audit_log` holds one row with actor, entity `location`, before `20`, after `30` and timestamp.
- Given a TA, Security or Interviewer user calls `/admin/locations/:id/settings`, then the API returns 403 and the attempt is logged.
- Given the Admin last signed in more than 15 minutes ago, then the save is refused until they sign in again (AUTH-06).

### US-11-05 Manage cabins

**As an** Admin, **I want** to add cabins and edit their name, capacity and active status, **so that** TA can only book cabins that exist and are in use.
**Priority:** Must
**BRD refs:** ADM-02, §10 `rooms`, §11 `/admin/rooms`
**Acceptance criteria:**
- Given the Admin creates a cabin with a name and a capacity of 1 or more, then it is saved as active for the Admin's location and appears in `/rooms/availability`.
- Given the Admin edits a cabin's name or capacity, then the change is saved and audited with before and after values.
- Given a missing name or a capacity below 1, then the API returns 422.
- Given a non-Admin user calls `/admin/rooms`, then the API returns 403.

### US-11-06 Deactivate a cabin safely

**As an** Admin, **I want** to see which future visits use a cabin before I deactivate it, **so that** no booked candidate is left without a room.
**Priority:** Must
**BRD refs:** ADM-02, BR-03
**Acceptance criteria:**
- Given a cabin with future bookings, when the Admin deactivates it, then the system lists the affected visits (date, time, round, TA owner) and asks for confirmation before saving.
- Given the Admin confirms, then the cabin becomes inactive and is no longer offered for new bookings or reassignment.
- Given a cabin with no future bookings, then it is deactivated without the impact list.
- Given a deactivated cabin, then its row stays in `rooms` (cabins are kept permanently) and past visits still show it.

### US-11-07 Seed the initial configuration

**As an** Admin, **I want** the system to start with one office location, 5 cabins and the default feedback template, **so that** we can run interviews from day one without a data migration.
**Priority:** Must
**BRD refs:** §10 data migration note, §15 constraint (one office, 5 cabins), A-03, DEP-01
**Acceptance criteria:**
- Given an empty database, when the seed runs, then one location exists with time zone Asia/Kolkata and all §7 defaults, plus 5 active cabins and one default feedback template.
- Given the seed has already run, when it runs again, then no duplicate location, cabin or template is created.
- Given a fresh clone, when a developer runs `docker compose up`, then the stack starts with this seed data (local and dev).
- Given production, then no candidate or visit data is seeded (the database starts empty apart from configuration).

### US-11-08 Configure the retention period

**As an** Admin, **I want** to set the record retention period and see when the next retention run will happen, **so that** data is kept only as long as HR/Legal allow.
**Priority:** Should
**BRD refs:** ADM-07, §7 (Record retention), BO-6
**Acceptance criteria:**
- Given defaults, then the retention period is 3 years.
- Given the Admin enters 1–7 years, then the value is saved and audited; outside that range the API returns 422.
- Given the retention settings page, then it shows the date and time of the next scheduled run in the location time zone, and the result of the last run.
- Given the page, then it states that changes need HR/Legal approval.

### US-11-09 Run the retention job

**As the** business (HR/Legal), **I want** a scheduled job to delete photos and anonymise candidate details once the retention period has passed, **so that** we meet the 3-year retention policy and the DPDP Act.
**Priority:** Must
**BRD refs:** SPA-08, BR-12, BR-10, NFR-09, §4 in-scope item 11, BO-6, UAT-20
**Acceptance criteria:**
- Given a candidate whose last visit is more than 3 years old (see Open questions on start date), when the job runs, then the reference photo and all gate photos are deleted from object storage and their `photo_key` values are cleared.
- Given the same candidate, then name, email, phone, ID type and ID last 4 are replaced with non-identifying values that still satisfy the unique (email, phone) index.
- Given the same candidate, then `visit_events` rows are unchanged and visit counts in reports stay the same.
- Given a candidate inside the retention period, then nothing about them changes.
- Given each run, then the run is logged with start time, end time, candidates processed and failures; a second run on the same data changes nothing.

### US-11-10 Export one candidate's data on request

**As an** Admin, **I want** to export all data held on one candidate, **so that** HR/Legal can answer a data subject access request.
**Priority:** Must (§13 control)
**BRD refs:** SPA-09, SPA-05, NFR-09
**Acceptance criteria:**
- Given an HR/Legal-approved request, when the Admin exports a candidate, then the file contains the candidate's details and their visits, slots and decisions held in IVMS.
- Given the export, then it never holds a full ID number (only ID type and last 4).
- Given the export, then an `admin_audit_log` row records who exported which candidate and when.
- Given a non-Admin user, then the export returns 403.

### US-11-11 Anonymise one candidate on request

**As an** Admin, **I want** to anonymise one candidate immediately, **so that** an approved erasure request is handled without waiting 3 years.
**Priority:** Must (§13 control)
**BRD refs:** SPA-09, SPA-08, NFR-09
**Acceptance criteria:**
- Given an HR/Legal-approved request, when the Admin confirms anonymise, then the same steps as the retention job run for that candidate only: photos deleted, details anonymised, event log kept.
- Given the action, then an `admin_audit_log` row records actor, candidate id, time and reason.
- Given the candidate is already anonymised, then the action is refused with a clear message.

### US-11-12 Publish the privacy notice

**As the** business (HR/Legal), **I want** an approved privacy notice at a stable link used by the invite, **so that** candidates know what we collect, why, and that it is kept for 3 years.
**Priority:** Must
**BRD refs:** SPA-07, INV-01, NFR-09, §15 dependency (HR/Legal approval before go-live)
**Acceptance criteria:**
- Given go-live, then the privacy notice text has been approved by HR/Legal and is reachable without signing in.
- Given an invite email, then it contains the privacy-notice link (sent by 05-visit-scheduling-and-invitations).
- Given the notice, then it states the data collected (photo, contact details, ID type and last 4), the purpose and the retention period.
- Given check-in, then the candidate's confirmation of the notice is recorded (by 06-security-gate-check-in).
