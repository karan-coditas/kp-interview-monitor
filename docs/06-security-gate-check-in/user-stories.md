# 06 Security Gate Check-in — User Stories

These stories cover what Security does at the gate, from seeing who is expected to approving or denying entry.

### US-06-01 See today's queue board

**As a** Security user, **I want** a board of today's visits in columns Expected, Arrived, In interview, Overtime and Checked out, **so that** I know who is expected, who is here and where each candidate is.
**Priority:** Must
**BRD refs:** SEC-01, NFR-03, SPA-04, BO-2
**Acceptance criteria:**
- Given Security signs in, then the home screen is the board for today (location time zone) showing only visits at the Security user's location.
- Given a visit card, then it shows candidate name, reference photo, position, slot time, cabin and a live countdown computed from server time (not the browser clock).
- Given a visit changes state on any screen (created, rescheduled, arrived, checked in, denied), then every Security board at that location reflects it within 2 seconds without a page reload.
- Given photos on cards, then they load through pre-signed URLs valid for 5 minutes and are never public links.

### US-06-02 Search the board on drive days

**As a** Security user, **I want** to search the board by name or phone, **so that** I can find a candidate quickly when 50 are expected.
**Priority:** Must
**BRD refs:** SEC-02, NFR-01, UAT-18, R-02
**Acceptance criteria:**
- Given a board with 50 visits, when Security types part of a name or phone number, then matching cards are shown in under 2 seconds.
- Given 50 visits, then scrolling, filtering and opening a card stay responsive (API reads under 300 ms at the 95th percentile).
- Given a search result, when Security opens it, then the check-in drawer opens for that visit.

### US-06-03 Open a visit by scanning the invite QR

**As a** Security user, **I want** to scan the candidate's invite QR with the webcam or a USB scanner, **so that** the right visit opens without typing.
**Priority:** Must
**BRD refs:** SEC-03, INV-02, INV-03
**Acceptance criteria:**
- Given a valid token for a Scheduled visit today at my location, when I scan it, then `GET /visits/lookup?qr=` returns the visit and the check-in drawer opens.
- Given an unknown token, a cancelled visit's token, a rescheduled visit's old token, or a token for another date, when I scan it, then a clear error names the reason and no check-in starts.
- Given the token belongs to a visit already Arrived, Checked in, Denied or No-show, then the drawer shows its current status and offers no arrive action.
- Given a USB scanner types the token and presses Enter, then the result is the same as a webcam scan.

### US-06-04 Enforce the check-in window with an override

**As a** Security user, **I want** the system to warn me when a candidate arrives too early and ask for a reason to proceed, **so that** early check-ins are deliberate and recorded.
**Priority:** Must
**BRD refs:** SEC-04, A-01, UAT-06
**Acceptance criteria:**
- Given the first slot is at 11:00 and the check-in window is 30 min (allowed 0–120 min), when the candidate arrives at 10:30 or later, then arrive proceeds with no warning.
- Given the candidate arrives at 10:15 (45 min early), then a warning is shown and arrive requires an override reason; `POST /visits/:id/arrive` without one returns 422.
- Given an override reason is entered, then it is saved in the arrive event with actor and time.
- Given Admin changes the window to 60 min, then the next lookup uses 60 min.

### US-06-05 Mark arrived with a live gate photo

**As a** Security user, **I want** to capture a live photo of the candidate with the desk camera when I mark them arrived, **so that** there is a photo record of who entered.
**Priority:** Must
**BRD refs:** SEC-05, SPA-04, A-04
**Acceptance criteria:**
- Given the drawer is open on a Scheduled visit, when Security captures a photo, then it is uploaded directly to the private bucket via `POST /uploads/presign` (the photo never passes through the API).
- Given the upload succeeded, when Security confirms arrival, then `POST /visits/:id/arrive` moves the visit to Arrived, creates a `gate_photos` row (photo_key, captured_by, captured_at) and writes a `visit_events` row.
- Given no photo key is sent, then the API returns 422 and the visit stays Scheduled.
- Given the visit is not Scheduled, then arrive returns 409.

### US-06-06 Compare reference photo, live photo and ID last 4

**As a** Security user, **I want** the reference photo beside the live photo with the ID type and last 4 digits, **so that** I can decide whether this is the right person.
**Priority:** Must
**BRD refs:** SEC-06, BR-06, SPA-05
**Acceptance criteria:**
- Given an Arrived visit, then the verification drawer shows the reference photo and the live gate photo side by side, with ID type and ID last 4.
- Given the drawer, then no full ID number is ever shown or accepted.
- Given Security records photo "match" or "no match" and the ID check result, then the photo result is stored in `gate_photos.match_result` and both appear in the verify event.
- Given the checks are not yet recorded, then Approve and Deny are disabled; the system never approves on its own.

### US-06-07 Approve entry and record consent

**As a** Security user, **I want** to approve entry once checks are done and the candidate confirms the privacy notice, **so that** the candidate is checked in and can wait for the interview.
**Priority:** Must
**BRD refs:** SEC-07, SPA-07, UAT-07
**Acceptance criteria:**
- Given an Arrived visit with checks recorded, when Security ticks "candidate confirmed privacy notice" and "visitor badge handed over" and approves, then `POST /visits/:id/verify` moves the visit to Checked in and sets `check_in_at`.
- Given approval, then the verify event records the actor, time, consent confirmation and badge handover (no badge number is tracked).
- Given the privacy confirmation is missing, then the API returns 422.
- Given approval, then the card moves on the board and the candidate becomes available to the lobby queue (08-lobby-queue-and-check-out).

### US-06-08 Deny entry with a reason

**As a** Security user, **I want** to deny entry with a reason, **so that** a failed identity check is recorded and TA knows at once.
**Priority:** Must
**BRD refs:** SEC-08, BR-07, UAT-08
**Acceptance criteria:**
- Given an Arrived visit, when Security denies with a reason from the list plus optional free text, then the visit moves to Denied and `visits.deny_reason` is saved.
- Given no reason is chosen, then the API returns 422.
- Given a Denied visit, when its QR is scanned again or arrive or verify is called, then check-in is refused (409) for the rest of the day; TA must create a new visit.

### US-06-09 Tell the TA owner about arrival and denial in real time

**As a** TA, **I want** to be told the moment my candidate arrives or is denied, **so that** I can get the panel ready or follow up.
**Priority:** Must
**BRD refs:** SEC-08, SEC-09, NFR-03, UAT-07, UAT-08
**Acceptance criteria:**
- Given a visit moves to Arrived, then `visit.arrived` reaches the TA owner's screen within 2 seconds as a toast and a stored notification.
- Given a visit moves to Denied, then `visit.denied` reaches the TA owner and Admin within 2 seconds, with the reason.
- Given the TA owner is offline, then the notification is shown on their next sign-in.

### US-06-10 Protect lookup with rate limits and location scope

**As a** Security lead, **I want** QR lookup limited by rate and to my own location, **so that** tokens cannot be guessed and staff only see their own office.
**Priority:** Must
**BRD refs:** SPA-11, AUTH-07, SPA-01
**Acceptance criteria:**
- Given a user exceeds the lookup rate limit, then `/visits/lookup` returns 429 until the window resets.
- Given a Security user at location B scans a token for location A, then the API returns 403 and logs the attempt.
- Given a TA, Interviewer or Admin calls `/visits/lookup`, `/visits/:id/arrive` or `/visits/:id/verify`, then the API returns 403 and logs it.

### US-06-11 Fast desk console with keyboard shortcuts

**As a** Security user, **I want** a console built for a desk tablet or large monitor with shortcuts for scan, search and approve, **so that** I can check a candidate in within 2 minutes even at peak.
**Priority:** Should
**BRD refs:** SEC-10, NFR-10, R-02, BO-2
**Acceptance criteria:**
- Given the console, then keyboard shortcuts exist for scan, search and approve and are shown in the UI.
- Given a tablet (≥768 px) or a monitor (≥1280 px), then the board and drawer fit without horizontal scrolling.
- Given a trained guard, then scan → photo → verify → approve takes under 2 minutes.
