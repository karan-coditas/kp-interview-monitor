# 05 Visit Scheduling and Invitations — User Stories

These stories cover how TA schedules, changes and cancels visits, and the emails that go to candidates and interviewers as a result.

### US-05-01 Create a visit with one or more rounds

**As a** TA, **I want** to create a visit for a candidate on a date with a position title and one or more interview rounds, **so that** every interview visitor is in the system before they arrive.
**Priority:** Must
**BRD refs:** VIS-01, VIS-02, VIS-05, BR-01, BR-02, BR-11, BO-1, UAT-03
**Acceptance criteria:**
- Given an existing candidate with a reference photo, when TA submits a date, position title and at least one round with a cabin, one or more interviewers, a start and an end, then `POST /visits` creates the visit in Scheduled with TA as owner and the TA's location, and a `visit_events` row is written.
- Given TA adds a round, when TA sets the start time, then the end time defaults to start + the location's default slot length (60 min by default, allowed 15–240 min) and TA can change it.
- Given two rounds in the same visit overlap, or a round's end is not after its start, or a round falls outside the visit date in the location time zone, when TA saves, then the API returns 422 and nothing is saved.
- Given a visit with rounds entered out of order, when it is saved, then rounds are numbered 1, 2, 3… by start time (`round_no`).
- Given the visit is saved, then `visit.created` is emitted to Security and Admin and the visit shows on the Security board for that date.

### US-05-02 Prevent cabin double-booking with live conflict feedback

**As a** TA, **I want** to see a cabin clash as soon as I pick a cabin and time, and have the system refuse a double booking, **so that** two interviews never land in the same cabin.
**Priority:** Must
**BRD refs:** VIS-03, BR-03, UAT-04
**Acceptance criteria:**
- Given cabin 2 is booked 10:00–11:00, when TA picks cabin 2 at 10:30–11:30 in the form, then the form (using `GET /rooms/availability?date=`) shows the conflict before TA saves.
- Given the same clash, when the request reaches `POST /visits` or `PATCH /visits/:id`, then the API returns 409 with problem details naming the cabin and clashing time.
- Given two TAs save overlapping bookings for the same cabin at the same moment, then the `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at) WITH &&)` constraint lets exactly one succeed and the other gets 409.
- Given a slot ends at 11:00, when TA books the same cabin from 11:00, then the booking is accepted (ranges touch but do not overlap).
- Given a visit is cancelled, then its slots no longer block the cabin.

### US-05-03 Warn about interviewer double-booking

**As a** TA, **I want** a warning when an interviewer is already booked on an overlapping slot, **so that** I can fix the panel but still save if I choose to.
**Priority:** Should
**BRD refs:** VIS-04
**Acceptance criteria:**
- Given interviewer A is on a slot 14:00–15:00, when TA adds A to another slot 14:30–15:30 on the same day, then a warning names A and the clashing slot.
- Given the warning is shown, when TA saves anyway, then the visit is saved (the warning does not block).

### US-05-04 Allow only one visit per candidate per day

**As a** TA, **I want** the system to stop me creating a second visit for the same candidate on the same day, **so that** the gate and the reports never see duplicate visits.
**Priority:** Must
**BRD refs:** VIS-06, BR-01
**Acceptance criteria:**
- Given a candidate has a non-cancelled visit on 20 Dec, when TA creates another visit for that candidate on 20 Dec, then the API returns 409 and the form explains the existing visit.
- Given that visit is then cancelled, when TA creates a new visit for 20 Dec, then it is accepted.
- Given a direct insert bypasses the API, then the unique index on `visits (candidate_id, visit_date)` for non-cancelled visits rejects it.

### US-05-05 Send the candidate an invite with QR and privacy notice

**As a** candidate, **I want** an email with everything I need for my interview and a QR code, **so that** I know when and where to come and can get through the gate quickly.
**Priority:** Must
**BRD refs:** INV-01, INV-02, SPA-07, A-06, R-07, NFR-09
**Acceptance criteria:**
- Given a visit is created, then the candidate receives one invite email with date, time(s) in the location time zone, office address, position, "bring a government photo ID", a QR code and a privacy-notice link.
- Given the invite is generated, then the QR carries only a random opaque `qr_token` (no name, email, phone or visit id) and the token is valid only on the visit date.
- Given the email cannot be sent at create time, then the visit is still saved and the email is retried by the worker (email is sent asynchronously).
- Given the invite is sent or fails, then the send result is logged against the visit (see US-05-11).

### US-05-06 Tell interviewers they have been assigned

**As an** Interviewer, **I want** an email when I am added to an interview slot, **so that** I know the candidate, time and cabin without asking TA.
**Priority:** Must (from NTF-03)
**BRD refs:** NTF-03, §11 email table, UAT-03
**Acceptance criteria:**
- Given a visit with 2 rounds and 3 interviewers is created, then each interviewer receives one assignment email per slot they are on, with candidate name, position, round number, cabin, date and time.
- Given an interviewer is added to a slot by an edit, then only that interviewer receives an assignment email.
- Given the email contains candidate details, then it contains no photo and no ID details.

### US-05-07 Edit or reschedule a Scheduled visit

**As a** TA, **I want** to change a visit's details or times while it is still Scheduled, **so that** I can handle changes without cancelling and recreating it.
**Priority:** Must
**BRD refs:** VIS-07, INV-03, UAT-05
**Acceptance criteria:**
- Given a Scheduled visit, when TA changes the date or any slot time via `PATCH /visits/:id`, then the same checks as create run (cabin conflict, round overlap, one visit per day) and the visit stays Scheduled.
- Given a reschedule succeeds, then a new `qr_token` is issued, the old token is rejected at `/visits/lookup`, and the candidate receives an updated invite with the new QR.
- Given a reschedule succeeds, then the No-show check moves to the new first slot start + grace.
- Given the visit is in any status other than Scheduled, when TA tries to edit or reschedule, then the API returns 409.
- Given any edit, then a `visit_events` row records actor, time and before/after values, and `visit.updated` is emitted.

### US-05-08 Cancel a visit with a reason

**As a** TA, **I want** to cancel a visit with a reason, **so that** the cabin is freed and the candidate knows not to come.
**Priority:** Must
**BRD refs:** VIS-08, INV-03, BR-03
**Acceptance criteria:**
- Given a Scheduled visit, when TA calls `POST /visits/:id/cancel` with a reason, then the visit moves to Cancelled, its slots are cancelled and their cabins become free.
- Given the cancel succeeds, then the candidate receives a cancellation email, the QR token stops working at the gate, and the No-show check is removed.
- Given no reason is supplied, then the API returns 422.
- Given the visit is not Scheduled, then the API returns 409.

### US-05-09 Mark No-show automatically

**As a** TA, **I want** a visit to become No-show automatically if the candidate has not arrived by the first slot start + grace period, **so that** cabins and reports reflect reality without manual work.
**Priority:** Must
**BRD refs:** VIS-10, BR-08, A-02, UAT-14
**Acceptance criteria:**
- Given a visit with first slot at 10:00 and the default grace of 20 min (allowed 5–120 min), when the visit is still Scheduled at 10:20, then the worker moves it to No-show and writes a `visit_events` row with the system as actor.
- Given the visit moves to No-show, then the TA owner gets an in-app notification (stored, so it shows on next sign-in).
- Given the candidate was marked Arrived at 10:15, then the visit is not changed at 10:20.
- Given the visit was rescheduled or cancelled, then the old No-show job does nothing.

### US-05-10 See "My visits"

**As a** TA, **I want** to see my visits split into today, upcoming and past, with filters, **so that** I can manage my candidates from one screen.
**Priority:** Must
**BRD refs:** VIS-09, R-06
**Acceptance criteria:**
- Given TA opens My visits, then visits owned by that TA are shown in three tabs: today, upcoming and past (by visit date in the location time zone), with a status chip each.
- Given TA filters by status, date or position, then only matching visits are shown.
- Given another TA owns a visit, then it does not appear in this TA's list.
- Given a visit is Scheduled, then reschedule and cancel actions are available from the list; for other statuses they are hidden.
- Given Admin opens the visit list, then Admin can see all visits for the location but has no edit, reschedule or cancel actions.

### US-05-11 See email delivery failures on the visit

**As a** TA, **I want** to see when an invite, update or cancellation email failed to send, **so that** I can contact the candidate another way.
**Priority:** Should
**BRD refs:** INV-04, R-07
**Acceptance criteria:**
- Given an email job fails after its retries, then the failure is logged with the error and a "delivery failed" marker shows on the visit in My visits and the visit detail.
- Given the email later succeeds, then the marker clears.

### US-05-12 Use Admin-managed email templates

**As an** Admin, **I want** the invite and cancellation emails to use templates I can edit, **so that** wording can change without a release.
**Priority:** Could
**BRD refs:** INV-05
**Acceptance criteria:**
- Given Admin has saved a new invite template (editing UI in 11-administration-settings-and-data-retention), when the next invite is sent, then it uses the new template.
- Given any template, then the QR code and privacy-notice link are always included.
