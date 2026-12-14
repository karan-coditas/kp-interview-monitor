# 07 Time-Slot Engine and Extensions — User Stories

These stories cover starting, timing, extending and ending interview slots on the server clock.

### US-07-01 Start a slot ("Send to cabin")

**As a** Security user, **I want** to send a checked-in candidate to their cabin and start the slot, **so that** the interview is timed from its real start.
**Priority:** Must
**BRD refs:** SLT-01, BR-03, BR-04, BO-3, UAT-09
**Acceptance criteria:**
- Given a visit in Checked in and its next slot's cabin free, when Security calls `POST /slots/:id/start`, then `actual_start_at` is set to server time, the slot becomes IN_INTERVIEW, the visit becomes In interview and a `visit_events` row records the actor and time.
- Given the slot has started, then exactly two delayed jobs exist: `warn:{slotId}:v{n}` at `end_at` − warning lead time and `expire:{slotId}:v{n}` at `end_at`, where n is the slot's current `version`.
- Given the visit is not Checked in, or the slot is already started, or another slot in the same cabin is In interview or Overtime, when Security starts the slot, then the API returns 409 and nothing changes.
- Given a TA, Interviewer or Admin user, or a Security user from another location, when they call start, then the API returns 403 and the attempt is logged.

### US-07-02 Warning before the end time

**As a** Security user or TA owner, **I want** a warning shortly before a slot ends, **so that** I can prepare to end it, extend it or send in the next candidate.
**Priority:** Must
**BRD refs:** SLT-02, SLT-04, UAT-09
**Acceptance criteria:**
- Given a running slot and the location's warning lead time of 10 min (default, range 1–30 min), when server time reaches `end_at` − 10 min, then `slot.warning` is sent to Security and the TA owner and the slot card turns amber.
- Given an Admin has changed the warning lead time to 5 min, when a slot is started after the change, then the warning job is scheduled at `end_at` − 5 min.
- Given no Security or TA screen is open, when the warning fires, then a `notifications` row is stored and shown on next sign-in.
- Given the slot has been extended or ended since the job was scheduled, when the old warning job runs, then it exits without sending anything.

### US-07-03 Expiry moves the slot to Overtime

**As a** Security user, TA owner or Admin, **I want** a pinned alert with sound when a slot reaches its end time without being ended, **so that** no interview overruns unnoticed.
**Priority:** Must
**BRD refs:** SLT-03, SLT-04, NFR-03, BO-3, UAT-09
**Acceptance criteria:**
- Given a slot still IN_INTERVIEW, when the `slot-expire` job runs at `end_at`, then the slot becomes OVERTIME, the visit becomes Overtime, a `visit_events` row is written and `notifications` rows are created for Security, the TA owner and Admin.
- Given the expiry is raised, then `slot.expired` is emitted and Security sees a pinned alert with sound in the Alerts panel; the TA owner sees an expiry toast with a +15 min button.
- Given all browsers were closed at `end_at`, when a Security or TA user next signs in, then the expiry alert is shown as unread.
- Given the job's version does not match the slot's `version`, or the slot is no longer IN_INTERVIEW, when the job runs, then it exits with no status change and no alert.

### US-07-04 Safety-net sweeper for missed expiries

**As** the business, **I want** a sweeper that raises any expiry the timer jobs missed, **so that** every overrun is alerted within 60 seconds even after a Redis restart or lost job.
**Priority:** Must
**BRD refs:** SLT-10, NFR-03, NFR-05, DEP-08, R-01, BO-3, UAT-13
**Acceptance criteria:**
- Given the sweeper runs every minute, when it finds a slot with status IN_INTERVIEW and `end_at` before server now, then it applies the same Overtime transition, event, notifications and `slot.expired` as the expire job.
- Given Redis is restarted while a slot is running and its expire job is lost, when `end_at` passes, then the expiry is raised within 60 s of `end_at`.
- Given the expire job and the sweeper both try to raise the same slot, then exactly one Overtime transition, one `visit_events` row and one set of notifications exist (conditional update on `version` and status).
- Given the sweeper raises a missed expiry, then it logs it and records a missed-expiry metric that triggers a monitoring alert; a backed-up expiry queue also triggers an alert.

### US-07-05 Extend a slot by 15 minutes

**As a** TA, **I want** to add 15 minutes to a running or overtime slot with an optional reason, **so that** an interview that needs more time can continue on record.
**Priority:** Must
**BRD refs:** SLT-05, BR-05, BO-4, UAT-10
**Acceptance criteria:**
- Given a slot In interview or Overtime, when TA clicks +15 min on Running interviews or on the expiry toast, then `POST /slots/:id/extend` moves `end_at` by exactly 15 min, increments `version` and inserts one `extensions` row with `extended_by`, `minutes` = 15, optional `reason` and `created_at`.
- Given an overtime slot, when TA extends it twice, then `end_at` has moved by 30 min, 2 `extensions` rows exist and the slot is back to IN_INTERVIEW with the visit In interview.
- Given there is no limit on repeats, when TA extends the same slot a third or later time, then each extension is accepted and recorded.
- Given a Security, Interviewer or Admin user, when they call extend, then the API returns 403 (only TA can extend; Security can only end).
- Given a slot that is SCHEDULED or ENDED, when TA calls extend, then the API returns 409.

### US-07-06 Replace timers and tell Security the new end time

**As a** Security user, **I want** to be told the new end time when TA extends a slot, **so that** I do not end the interview early or wait on a stale countdown.
**Priority:** Must
**BRD refs:** SLT-07, BO-4, UAT-10
**Acceptance criteria:**
- Given a successful extension, then the old `warn` and `expire` jobs for the previous version are removed and new ones are scheduled for the new `end_at` and version.
- Given a successful extension, then `slot.extended` carrying the new end time is emitted and Security sees it in the Alerts panel with sound, and the card countdown updates.
- Given an old-version expire job still runs after the extension, then it exits without moving the slot to Overtime.

### US-07-07 Cabin clash check on extend

**As a** TA, **I want** to be warned when an extension would run into the cabin's next booking, **so that** I can move the next candidate to a free cabin or delay them instead of double-booking.
**Priority:** Must
**BRD refs:** SLT-06, BR-03, R-04, UAT-11
**Acceptance criteria:**
- Given the cabin has another slot starting before the new end time, when TA clicks +15 min, then no extension is saved and the response returns clash info: the next slot, its candidate and time, and the cabins free for that slot's time range.
- Given the clash warning, when TA picks a free cabin, then the next slot moves to that cabin and the extension is saved.
- Given the clash warning, when TA picks a delay, then the next slot is pushed back by 15 min, the extension is saved and the next candidate's card shows "delayed by 15 min" (see 08-lobby-queue-and-check-out).
- Given no slot in the cabin overlaps the new end time, when TA extends, then no clash warning is shown.

### US-07-08 End a round

**As a** Security user, **I want** to end a running or overtime slot from the Alerts panel or queue card, **so that** the cabin is freed and the visit moves on to its next round or to check-out.
**Priority:** Must
**BRD refs:** SLT-08, SLT-09, BR-03, UAT-12
**Acceptance criteria:**
- Given a slot In interview or Overtime, when Security clicks End slot (`POST /slots/:id/end`), then `actual_end_at` is set, the slot becomes ENDED, `version` increments, its timer jobs are removed and the cabin is free at once, even before `end_at`.
- Given round 1 of a 2-round visit is ended, then the visit returns to Checked in and waits for round 2, and `queue.updated` is emitted.
- Given the last round is ended, then the visit is ready for check-out (see 08-lobby-queue-and-check-out).
- Given the slot is already ENDED, when Security ends it again, then the API returns 409; given a TA user calls end, then the API returns 403.

### US-07-09 Server-authoritative countdowns

**As a** Security user or TA, **I want** countdowns that match the server clock, **so that** every screen shows the same remaining time regardless of the device clock.
**Priority:** Must
**BRD refs:** SLT-11, BR-11, NFR-03
**Acceptance criteria:**
- Given the browser receives `end_at` and server time (from `GET /me` and with slot payloads), when it renders a countdown, then it uses the server time offset, never the raw browser clock.
- Given a device clock set 10 min fast, when a slot has 20 min left on the server, then the countdown still shows 20 min.
- Given TA opens Running interviews, then each own running slot shows a live countdown and a +15 min button; amber after the warning, Overtime after expiry.
- Given a `slot.extended` event, then every open screen shows the new end time within 2 s.

### US-07-10 Optimistic concurrency on slot commands

**As a** TA or Security user, **I want** slot commands rejected when they are based on an old view of the slot, **so that** two people acting at once cannot double-extend or act on an ended slot.
**Priority:** Must
**BRD refs:** SLT-05, SLT-07, BR-04
**Acceptance criteria:**
- Given each start, extend and end request carries the slot `version` the client last saw, when that version differs from the stored one, then the API returns 409 and nothing changes.
- Given two TAs click +15 min on the same slot at the same time with the same version, then one request succeeds, the other gets 409, and only one `extensions` row exists.
- Given a 409 for a stale version, then the client refetches the slot and shows the current end time and status.
