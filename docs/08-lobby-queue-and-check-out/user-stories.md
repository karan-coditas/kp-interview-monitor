# 08 Lobby Queue and Check-out — User Stories

These stories cover the lobby queue, cabin reassignment, delay labels and every kind of check-out.

### US-08-01 Highlight the next candidate to send in

**As a** Security user, **I want** the queue to highlight who to send in when a cabin frees up, **so that** cabins are reused at once and candidates go in the right order.
**Priority:** Must
**BRD refs:** QUE-01, BR-03, UAT-12
**Acceptance criteria:**
- Given several Checked in candidates, when a cabin frees up, then the queue ranks them by their next slot's start time, keeps only those whose slot cabin is free now, and highlights the first with a "Send in" button.
- Given a cabin whose slot is In interview or Overtime, then it is not free and no candidate for it is highlighted; it frees only when its slot ends or its visit is checked out.
- Given Security ends round 1 of a 2-round visit, then the cabin is freed and the queue highlights the next candidate for that cabin, while the first visit waits for round 2.
- Given Security clicks "Send in", then the slot starts through `POST /slots/:id/start` (see 07-time-slot-engine-and-extensions) and the card moves to the In interview column.

### US-08-02 Live queue on every security screen

**As a** Security user, **I want** queue changes to appear on every security screen at my location within 2 seconds, **so that** two guards never send in different candidates for the same cabin.
**Priority:** Must
**BRD refs:** QUE-02, NFR-03
**Acceptance criteria:**
- Given two Security screens open at the same location, when a cabin frees, a candidate is sent in, reassigned or checked out, then `queue.updated` reaches both screens and the board refreshes within 2 s.
- Given a Security user at another location, then they never receive this location's `queue.updated`.
- Given a screen missed a socket event, when it refetches the day list, then it shows the same queue as REST returns.

### US-08-03 Move a waiting candidate to another free cabin

**As a** Security user, **I want** to move a waiting candidate's next round to another free cabin, **so that** the candidate does not wait when their booked cabin is still busy.
**Priority:** Should
**BRD refs:** QUE-04, BR-03, BR-04, R-04
**Acceptance criteria:**
- Given a Checked in candidate whose next slot is SCHEDULED, when Security calls `POST /slots/:id/reassign` with a cabin free for the slot's time range, then the slot's `room_id` changes, a `visit_events` row records old and new cabin with the actor, and `queue.updated` is emitted.
- Given the target cabin already holds an overlapping active slot, then the API returns 409 and the slot keeps its cabin; given the target cabin is inactive, then the API returns 422.
- Given the slot has already started or ended, then the API returns 409.
- Given a TA, Interviewer or Admin user, or Security from another location, then the API returns 403.

### US-08-04 Tell the TA owner and interviewers about a cabin change

**As a** TA owner or interviewer, **I want** to be notified when a candidate on my slot is moved to another cabin, **so that** the panel goes to the right room.
**Priority:** Should
**BRD refs:** QUE-04
**Acceptance criteria:**
- Given a successful reassign, then a `notifications` row and real-time toast go to the TA owner and to each interviewer on that slot, naming the candidate, round, old cabin and new cabin.
- Given the interviewer is not signed in, when they next sign in, then the notification appears as unread.
- Given the interviewer opens My interviews, then the slot shows the new cabin.

### US-08-05 Show "delayed by N min" on waiting cards

**As a** Security user, **I want** a waiting candidate's card to show how long their round has been pushed back by an extension, **so that** I can tell the candidate and plan the lobby.
**Priority:** Should
**BRD refs:** QUE-03, SLT-06, R-04, UAT-11
**Acceptance criteria:**
- Given TA extends a slot and chooses to delay the next candidate in the same cabin, then that candidate's card shows "delayed by 15 min".
- Given the same slot is delayed by a second extension, then the card shows "delayed by 30 min" (N is the total minutes the slot's start moved from its original time).
- Given the delayed candidate is sent in or moved to a free cabin, then the label no longer shows on the queue.

### US-08-06 Normal check-out after the last round

**As a** Security user, **I want** to check a visitor out after their last round ends, recording the time and the badge return, **so that** the visit is closed and the building record is complete.
**Priority:** Must
**BRD refs:** CHK-01, BR-03, BR-04, RPT-01, UAT-15
**Acceptance criteria:**
- Given every slot of the visit is ENDED, when Security calls `POST /visits/:id/checkout`, then `check_out_at` is set to server time, badge return is recorded, the visit becomes Checked out and a `visit_events` row records the actor.
- Given the check-out, then `visit.updated` and `queue.updated` are emitted and the admin "Live now" checked-out count increases.
- Given a round is still SCHEDULED, In interview or Overtime, when Security tries a normal check-out, then the API returns 409.
- Given the visit is already Checked out, or is Scheduled, Cancelled, No-show or Denied, then the API returns 409; given a TA, Interviewer or Admin user, then 403.

### US-08-07 Early check-out with a reason

**As a** Security user, **I want** to check a visitor out early with a reason when they leave or the interview is aborted, **so that** their remaining rounds are cancelled and cabins freed for others.
**Priority:** Must
**BRD refs:** CHK-02, BR-03, BR-04
**Acceptance criteria:**
- Given a visit Checked in, In interview or Overtime, when Security checks out early with a reason, then the visit becomes Checked out with `check_out_at` and the reason in the event log.
- Given a slot is In interview or Overtime at that moment, then it is ended, its timer jobs are invalidated and no warning or expiry fires for it afterwards.
- Given remaining SCHEDULED slots, then they become CANCELLED and their cabins are free for those time ranges; `queue.updated` is emitted.
- Given no reason is given, then the API returns 422 and nothing changes.

### US-08-08 Flag visits still open at end of day

**As a** Security user or Admin, **I want** visits still checked in at the end-of-day time to be flagged, **so that** no visitor is left recorded as inside the building.
**Priority:** Should
**BRD refs:** CHK-03
**Acceptance criteria:**
- Given the location's end-of-day time is 21:00 (default) in its time zone, when server time reaches 21:00, then every visit for today that is checked in and not checked out is flagged to Security and Admin through `notifications` and real-time alerts.
- Given an Admin changes the end-of-day time to 20:00, then the next check runs at 20:00.
- Given all of today's visits are Checked out, Cancelled, No-show or Denied, then nothing is flagged.
