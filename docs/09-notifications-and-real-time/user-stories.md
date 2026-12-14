# 09 Notifications and Real Time — User Stories

These stories cover how notifications are delivered: sockets, toasts, sound, the notification centre and email. The business triggers belong to the modules that raise them.

### US-09-01 Authenticated socket connection with server-assigned rooms
**As a** signed-in staff user, **I want** my browser to open a live connection that joins only the rooms for my role and location, **so that** I get the updates meant for me and nothing else.
**Priority:** Must
**BRD refs:** NTF-01, AUTH-07, SPA-01
**Acceptance criteria:**
- Given a Security user at location L with a valid access token, when the socket connects, then the server joins them to `loc:L:security` and `user:{id}` only.
- Given a TA user, when the socket connects, then they join `user:{id}` (and `loc:L:ta`); given an Admin, they join `admin`; given an Interviewer, they join `user:{id}` only.
- Given a missing, expired or invalid token, or a user with no role, when the socket connects, then the connection is refused and the user joins no rooms.
- Given a connected client, when it asks to join another location's room or `admin`, then the server ignores the request and the client gets no events from that room.
- Given an Admin deactivates a user, when that happens, then the user's open sockets are disconnected.

### US-09-02 Route domain events to the right rooms within 2 seconds
**As a** Security, TA or Admin user, **I want** state changes made anywhere in the system to reach my screen within 2 seconds, **so that** the queue, countdowns and alerts always match reality.
**Priority:** Must
**BRD refs:** NFR-03, NFR-05, QUE-02, SEC-09, SEC-08, SLT-07
**Acceptance criteria:**
- Given a source module publishes an event, when it is delivered, then it goes to the rooms in the §11 routing table: for example, `visit.arrived` to the TA owner only, `slot.expired` to `loc:{id}:security`, the TA owner and `admin`, and `queue.updated` to `loc:{id}:security`.
- Given a state change is committed, when connected clients are measured, then they receive the event within 2 s (NFR-03; QUE-02 for security screens).
- Given 2 or more API containers, when the worker or any API replica emits an event, then clients connected to every replica receive it (Redis adapter).
- Given another TA at the same location, when `visit.arrived` is sent for a visit they do not own, then they do not receive it.

### US-09-03 Socket provider keeps the screen in sync with the server
**As a** front-end developer, **I want** one socket provider that maps each event to a TanStack Query cache update or invalidation, **so that** screens update live while REST stays the source of truth.
**Priority:** Must
**BRD refs:** NTF-01, NFR-03, SLT-11
**Acceptance criteria:**
- Given `slot.extended` with a new `end_at`, when the provider receives it, then it updates the slot in the cache and the countdown uses the new end time without a full refetch.
- Given `visit.created`, `visit.updated` or `queue.updated`, when received, then the affected visit and queue queries are invalidated and refetched.
- Given the socket disconnects and reconnects, when it reconnects, then all active queries are refetched so that missed events do not leave stale data.
- Given any event, when the provider handles it, then countdowns are still computed from server time (`/me` server-time offset), never the browser clock.

### US-09-04 Real-time toasts with sound for slot alerts
**As a** Security or TA user, **I want** warning, expiry and extension alerts shown as toasts with sound, **so that** I notice them even when I am not looking at the screen.
**Priority:** Must
**BRD refs:** NTF-01, SLT-02, SLT-03, SLT-07, SEC-08, SEC-09
**Acceptance criteria:**
- Given `slot.warning` (end time − 10 min by default), when it arrives, then Security and the TA owner see an amber toast with sound and the card turns amber.
- Given `slot.expired`, when it arrives, then Security, the TA owner and Admin see a pinned alert with sound. It stays until the slot is ended or extended.
- Given `slot.extended`, when it arrives, then Security sees a toast with sound that shows the new end time, and any pinned expiry alert for that slot clears.
- Given the TA owner receives an expiry toast, when it is shown, then it offers a +15 min action that calls `POST /slots/:id/extend`.
- Given `visit.arrived` or `visit.denied`, when it arrives, then the TA owner sees a toast at once (no sound required by NTF-01).

### US-09-05 Security cannot mute overtime alert sounds
**As a** Security lead, **I want** overtime alert sounds that desk users cannot switch off, **so that** an overrun is never missed.
**Priority:** Must
**BRD refs:** NTF-04, SLT-03, BO-3
**Acceptance criteria:**
- Given a Security user, when they open sound or notification settings, then there is no control that mutes overtime (`slot.expired`) sounds.
- Given a Security user has muted other sounds (if allowed), when `slot.expired` arrives, then the sound still plays.
- Given a non-Security user, when they mute alert sounds, then the preference is kept in UI state (Zustand) and applies to them only.

### US-09-06 Notification centre with unread count and mark-as-read
**As a** staff user, **I want** a notification centre with an unread count, **so that** I can review alerts and clear the ones I have handled.
**Priority:** Must
**BRD refs:** NTF-01, NTF-02
**Acceptance criteria:**
- Given stored notifications for me, when I open the notification centre, then `GET /notifications` lists them newest first with type, visit, slot and time, and shows the unread count.
- Given an unread notification, when I mark it as read, then `PATCH /notifications/:id/read` sets `read_at` and the unread count drops by 1.
- Given a notification addressed to another user or location, when I try to read or mark it, then the API returns 403/404 and logs the attempt.
- Given a new stored alert arrives over the socket, when it is shown, then the unread count goes up without a page reload.

### US-09-07 Stored alerts survive while offline and appear on next sign-in
**As a** Security or TA user, **I want** alerts raised while my screen was closed to be waiting when I sign in, **so that** I never miss a warning or expiry.
**Priority:** Must
**BRD refs:** NTF-02, SLT-04, UAT-09
**Acceptance criteria:**
- Given a user-facing alert is published, when it is processed, then a `notifications` row is written before the socket emit, whether or not anyone is connected.
- Given all browsers are closed while a slot warning and expiry fire, when Security and the TA owner sign in, then both alerts show as unread (UAT-09).
- Given notifications older than 90 days, when the cleanup job runs, then they are deleted (§10 retention).

### US-09-08 Email delivery channel for system emails
**As a** candidate or interviewer, **I want** to receive the emails the system sends to me, **so that** I know about my interview, changes to it, and pending feedback.
**Priority:** Must
**BRD refs:** NTF-03, A-07, R-07, DEP-04, SPA-12, UAT-03, UAT-17
**Acceptance criteria:**
- Given a source module asks for an email (candidate invite, updated invite, cancellation, interviewer assignment, feedback reminder or overdue), when the request is accepted, then a job is queued on BullMQ and the worker sends it with Nodemailer over SMTP or Amazon SES.
- Given the local Docker stack, when any email is sent, then it appears in Mailpit (UI on port 8025) and no real email leaves the machine.
- Given staging or production, when an email is sent, then it comes from the company sending domain and passes SPF and DKIM (DMARC aligned). SMTP/SES credentials come from the secrets manager, never from the image.
- Given only email is in scope, when a notification is sent to a candidate, then no SMS or WhatsApp channel exists or is called.

### US-09-09 Email delivery failures are retried, logged and shown to TA
**As a** TA, **I want** to see on the visit when an email to my candidate failed, **so that** I can contact the candidate another way.
**Priority:** Should
**BRD refs:** INV-04
**Acceptance criteria:**
- Given the SMTP/SES call fails, when the job runs, then it is retried with backoff.
- Given all retries fail, when the job gives up, then the failure (type, recipient, time, error) is logged and linked to the visit.
- Given a failed email on a visit, when the TA owner opens the visit, then the failure is shown on it.

### US-09-10 Throttled live metrics for the admin dashboard
**As an** Admin, **I want** dashboard tiles to refresh themselves, **so that** I can see what is happening now without reloading the page.
**Priority:** Must
**BRD refs:** RPT-01, BO-7, NFR-03
**Acceptance criteria:**
- Given an Admin on the dashboard, when visits change, then `metrics.tick` is sent to the `admin` room no more often than every 10 s and no less often than every 30 s while there is activity.
- Given a non-Admin user, when `metrics.tick` is emitted, then they do not receive it.
- Given `metrics.tick`, when the provider receives it, then it invalidates the dashboard queries (built in 12-reporting-and-admin-dashboard).

### US-09-11 Post expiry alerts to Teams or Slack (later phase)
**As an** Admin, **I want** expiry alerts posted to a Teams or Slack channel, **so that** people away from the console also see overruns.
**Priority:** Could
**BRD refs:** NTF-05
**Acceptance criteria:**
- Given a webhook URL is configured for the location, when `slot.expired` is published, then a message with cabin, round, slot end time and minutes over is posted to the channel. It contains no photo, contact details or ID data.
- Given the webhook call fails, when it fails, then the error is logged and in-app alerts are not delayed or blocked.
- Given no webhook is configured, when an expiry fires, then nothing is posted.
