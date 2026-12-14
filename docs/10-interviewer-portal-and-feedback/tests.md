# 10 Interviewer Portal and Feedback — Minimum Test Cases

These are the minimum test cases needed to accept the interviewer portal and feedback module.

| ID | Title | Type | Preconditions | Steps | Expected result | Covers |
| --- | --- | --- | --- | --- | --- | --- |
| TC-10-01 | Interviewer lands on My interviews | E2E | User with Interviewer role | 1) Sign in with Google 2) Open a TA route by URL | Lands on My interviews; TA route blocked | US-10-01, AUTH-01, AUTH-07 |
| TC-10-02 | Interviewer blocked from other roles' APIs | API | Interviewer token | 1) `GET /visits` 2) `POST /slots/:id/extend` 3) `GET /admin/metrics` | All return 403; denials logged | US-10-01, AUTH-07 |
| TC-10-03 | My interviews returns only own slots | API | Interviewer on 2 slots today and 1 tomorrow; another slot without them | 1) `GET /interviewer/slots?date=today` 2) Same with tomorrow's date | 2 slots, then 1; each has name, photo URL, position, round, cabin, times | US-10-02, FBK-01 |
| TC-10-04 | Portal usable on mobile | E2E | Interviewer with a pending slot | 1) Use a 375 px viewport 2) Open My interviews 3) Submit feedback | No horizontal scrolling; form submits | US-10-01, NFR-12 |
| TC-10-05 | Slot end makes feedback pending per interviewer | Integration | Slot with interviewers I1 and I2, In interview | 1) Security calls `POST /slots/:id/end` 2) Read both pending lists | Slot pending for both I1 and I2 | US-10-03, FBK-02 |
| TC-10-06 | Never-started slots are not pending | Integration | Visits that ended No-show, Cancelled, and early check-out with a remaining slot | 1) Read the panel's pending lists 2) `POST /slots/:id/feedback` on each slot | Not listed; submissions return 409 | US-10-03, BR-09, CHK-02 |
| TC-10-07 | Submit valid feedback | API | Slot ended; I1 on the panel; default template has 3 criteria | 1) I1 `POST /slots/:id/feedback` with Hire, rating 4, 3 scores, comments | 201; row saved with `submitted_by` = I1; visit event written; slot removed from I1's pending list | US-10-04, FBK-03 |
| TC-10-08 | Feedback validation | API | As TC-10-07 | 1) Rating 6 2) No recommendation 3) One criterion missing 4) Score outside the template scale | Each returns 422 with field errors; nothing saved | US-10-04, FBK-03 |
| TC-10-09 | Non-panel interviewer cannot submit | API | I3 not in the slot's `interviewer_ids` | 1) I3 `POST /slots/:id/feedback` | 403; logged | US-10-04, BR-09, AUTH-07 |
| TC-10-10 | Only interviewers can submit | API | TA owner, Admin and Security tokens | 1) Each role posts feedback for the slot | 403 for all three | US-10-04, BR-09 |
| TC-10-11 | Duplicate submission rejected | API | I1 already submitted | 1) I1 posts again 2) Fire 2 concurrent posts as I2 | Step 1: 409, original unchanged; step 2: one 201, one 409; one row for I2 | US-10-05, FBK-04, UAT-16 |
| TC-10-12 | Edit within 24 h is saved and logged | API | I1 submitted 2 h ago | 1) `PATCH /slots/:id/feedback` changing the rating to 3 | 200; rating 3; event logged with actor and before/after values | US-10-06, FBK-05, SPA-10 |
| TC-10-13 | Edit after 24 h is locked | API | I1 submitted 24 h 1 min ago (test clock) | 1) `PATCH /slots/:id/feedback` | 409 locked; row unchanged; UI shows it read-only | US-10-06, FBK-05 |
| TC-10-14 | Reminder at 4 h, overdue at 24 h | Integration | Slot ended; I1 and I2 pending; fake clock; Mailpit | 1) I2 submits at 1 h 2) Advance to 4 h 3) Advance to 24 h | I1 gets a reminder at 4 h and an overdue email at 24 h, and the slot is flagged overdue; I2 gets no emails | US-10-07, FBK-06, UAT-17 |
| TC-10-15 | Reminder times follow location settings | Integration | Location reminder set to 2 h and overdue to 12 h | 1) End a slot 2) Advance the clock to 2 h and 12 h | Emails sent at 2 h and 12 h | US-10-07, FBK-06 |
| TC-10-16 | TA owner and Admin can read; others cannot | API | Slot with 2 submissions; TA1 owns the visit; TA2 does not | 1) TA1 `GET` 2) Admin `GET` 3) TA2 `GET` 4) Security `GET` | TA1 and Admin see both; TA2 and Security get 403 | US-10-08, FBK-07, UAT-16 |
| TC-10-17 | Peer feedback hidden until own submission | API | I1 submitted; I2 not yet | 1) I2 `GET /slots/:id/feedback` 2) I2 submits 3) I2 `GET` again | Step 1: no I1 feedback; step 3: both visible | US-10-09, FBK-08 |
| TC-10-18 | Admin template CRUD and single default | API | Admin signed in within 15 min; template A is default | 1) Create B with 4 criteria 2) Mark B default 3) Edit B 4) Retire A | Exactly one default (B); an `admin_audit_log` row for each change | US-10-10, ADM-04, ADM-06 |
| TC-10-19 | Non-Admin cannot manage templates | API | TA, Interviewer and Security tokens | 1) Each calls `POST /admin/feedback-templates` | 403 for all | US-10-10, AUTH-07 |
| TC-10-20 | Form follows the default template | E2E | Admin made template B (4 criteria) the default | 1) Interviewer opens a pending slot | Form shows the 4 recommendation values, rating 1–5, B's 4 criteria and comments | US-10-04, US-10-10, FBK-03 |
| TC-10-21 | UAT-16 end to end | E2E | 1-round visit, 2 interviewers, staging | 1) Security starts and ends the slot 2) Both interviewers submit 3) One submits again 4) TA owner opens the visit | Saved once each; second submit rejected; TA owner reads both | US-10-03, US-10-04, US-10-05, US-10-08, UAT-16 |
