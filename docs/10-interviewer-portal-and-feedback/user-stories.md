# 10 Interviewer Portal and Feedback — User Stories

These stories cover the interviewer's own screens, scorecard feedback, reminders, who can see feedback, and Admin management of feedback templates.

### US-10-01 Interviewer signs in to their own portal
**As an** Interviewer, **I want** to sign in with my company Google account and land on my interviews, **so that** I can work without TA entering feedback for me.
**Priority:** Must
**BRD refs:** AUTH-01, AUTH-03, AUTH-07, FBK-01
**Acceptance criteria:**
- Given a user with the Interviewer role, when they sign in with Google SSO, then they land on "My interviews".
- Given an Interviewer, when they open a TA, Security or Admin route or call those APIs, then the UI blocks the route and the API returns 403, which is logged.
- Given a phone-sized screen, when an Interviewer uses My interviews and the feedback form, then both are fully usable (NFR-12).

### US-10-02 See my interviews for today and upcoming days
**As an** Interviewer, **I want** to see my own interviews with the candidate's name, photo, position, round, cabin and time, **so that** I know who I am meeting, where and when.
**Priority:** Must
**BRD refs:** FBK-01, SPA-04
**Acceptance criteria:**
- Given I am in `interviewer_ids` on 2 slots today and 1 tomorrow, when I call `GET /interviewer/slots?date=<today>`, then I get exactly the 2 slots for today, and the date filter returns tomorrow's slot.
- Given a slot in the list, when it is shown, then it has candidate name, photo, position, round number, cabin and start and end time in the location time zone.
- Given a candidate photo, when it is shown, then it loads through a pre-signed URL valid for 5 minutes.
- Given slots where I am not on the panel, when I call the endpoint, then they are not returned.

### US-10-03 Pending-feedback list
**As an** Interviewer, **I want** a list of slots where my feedback is still due, **so that** I don't forget any.
**Priority:** Must
**BRD refs:** FBK-02, BR-09
**Acceptance criteria:**
- Given a slot with 2 interviewers, when Security ends it, then the slot appears as pending feedback for both.
- Given I submit feedback for a pending slot, when I reload the list, then that slot is no longer pending for me but still pending for the other interviewer.
- Given a slot that never started (No-show, Cancelled, Denied or cancelled by early check-out), when I view the list, then it does not appear.
- Given a pending item more than 24 h after slot end, when it is shown, then it is marked overdue.

### US-10-04 Submit scorecard feedback from the active template
**As an** Interviewer, **I want** to fill in a scorecard built from the default template, **so that** every panel assesses candidates the same way.
**Priority:** Must
**BRD refs:** FBK-03, BR-09, SPA-10
**Acceptance criteria:**
- Given the default template, when I open the form, then it shows recommendation (Strong hire, Hire, No hire, Strong no hire), overall rating 1–5, a score for each template criterion, and comments.
- Given a completed form, when I submit it, then `POST /slots/:id/feedback` stores recommendation, rating, criteria (jsonb), comments, `submitted_by` and `submitted_at`, and writes a visit event.
- Given a missing recommendation, a rating outside 1–5, or a criterion score missing or out of scale, when I submit, then the API returns 422 with field errors. The same Zod schema runs on the client and the API.
- Given I am not on the slot's panel, or the slot has not started, when I submit, then the API returns 403 or 409 respectively.

### US-10-05 One feedback per interviewer per slot
**As a** TA lead, **I want** each interviewer to submit only one feedback per slot, **so that** results aren't duplicated or skewed.
**Priority:** Must
**BRD refs:** FBK-04, UAT-16
**Acceptance criteria:**
- Given I have already submitted feedback for a slot, when I submit again, then the API returns 409 and the first submission is unchanged.
- Given two submissions from me for the same slot at the same moment, when both reach the database, then the unique index on `feedback (slot_id, submitted_by)` lets only one be stored.
- Given another interviewer on the same slot, when they submit, then their feedback is accepted.

### US-10-06 Edit feedback for 24 hours, then lock
**As an** Interviewer, **I want** to correct my feedback for 24 hours after submitting it, **so that** I can fix mistakes before it becomes final.
**Priority:** Should
**BRD refs:** FBK-05, SPA-10, NFR-17
**Acceptance criteria:**
- Given feedback submitted less than 24 h ago, when I edit it, then `PATCH /slots/:id/feedback` saves the change and logs actor, time, and before and after values.
- Given feedback submitted 24 h or more ago, when I try to edit it, then the API returns 409 (locked) and the UI shows it read-only.
- Given another user's feedback, when I try to edit it, then the API returns 403.

### US-10-07 Feedback reminders and overdue flag
**As a** TA lead, **I want** interviewers reminded about missing feedback and late feedback flagged, **so that** 90% of slots have feedback within 24 hours.
**Priority:** Should
**BRD refs:** FBK-06, NTF-03, R-05, BO-5, UAT-17
**Acceptance criteria:**
- Given a slot ended and my feedback is pending, when 4 h have passed since slot end, then I receive a reminder email (sent through 09-notifications-and-real-time).
- Given my feedback is still pending 24 h after slot end, when the overdue job runs, then I receive an overdue email and the slot is flagged overdue for the dashboard overdue list (RPT-08).
- Given I submit before a reminder is due, when the job fires, then no email is sent.
- Given Admin changes the location's reminder or overdue time (1–72 h), when the next slot ends, then its jobs use the new values.

### US-10-08 TA owner and Admin read feedback
**As a** TA owner, **I want** to read all feedback for my visits (and Admin for all visits), **so that** hiring decisions are based on the panel's input.
**Priority:** Must
**BRD refs:** FBK-07, AUTH-07, UAT-16
**Acceptance criteria:**
- Given I own a visit, when I call `GET /slots/:id/feedback` for any of its slots, then I see every interviewer's submission.
- Given a visit owned by another TA, when I request its feedback, then the API returns 403.
- Given an Admin, when they request feedback for any slot, then they see all submissions.
- Given a Security user, when they request feedback, then the API returns 403 and no feedback appears on any Security screen.

### US-10-09 Panel feedback stays hidden until I submit mine
**As an** Interviewer, **I want** other panel members' feedback hidden until I have submitted my own, **so that** my assessment is independent.
**Priority:** Should
**BRD refs:** FBK-08
**Acceptance criteria:**
- Given I have not submitted for a slot, when I call `GET /slots/:id/feedback`, then no other interviewer's feedback is returned.
- Given I have submitted, when I call it again, then I see my own and the other panel members' submissions for that slot.
- Given I am not on the slot's panel, when I call it, then the API returns 403.

### US-10-10 Admin manages feedback templates
**As an** Admin, **I want** to create, edit and retire feedback templates and mark one as default, **so that** the scorecard matches what we assess.
**Priority:** Must
**BRD refs:** ADM-04, ADM-06, AUTH-06
**Acceptance criteria:**
- Given an Admin, when they create a template with a name and criteria (each with a label and scale), then it is saved in `feedback_templates` with criteria as jsonb.
- Given template B is marked default, when the change is saved, then B has `is_default = true`, the previous default has `false`, and exactly one default exists.
- Given any create, edit, default change or removal, when it is saved, then an `admin_audit_log` row records actor, time, and before and after values.
- Given a non-Admin user, when they call `/admin/feedback-templates`, then the API returns 403.
- Given a fresh install, when seed data loads, then one default template exists (§10 data migration).
