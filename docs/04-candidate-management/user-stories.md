# 04 Candidate Management — User Stories

These stories cover creating, deduplicating, searching and editing candidates, and handling the reference photo and masked ID safely.

### US-04-01 Create a candidate
**As a** TA, **I want** to create a candidate with name, contact details, ID type, ID last 4 and a reference photo, **so that** I can schedule a visit and Security has something to verify against.
**Priority:** Must
**BRD refs:** CAN-01, §3 role matrix, AUTH-07
**Acceptance criteria:**
- Given a TA fills full name, email, phone, ID type, ID last 4 and an uploaded reference photo, when they submit `POST /candidates`, then the candidate is saved and its id is returned for visit scheduling.
- Given full name, email, phone or reference photo is missing, when the form is submitted, then the API returns 422 naming the missing field and nothing is saved.
- Given an invalid email or phone format, when the form is submitted, then the API returns 422.
- Given a Security, Interviewer or Admin user, when they call `POST /candidates`, then the API returns 403 and the attempt is logged.

### US-04-02 Upload the reference photo with a pre-signed URL
**As a** TA, **I want** to upload the candidate's photo straight to secure storage, **so that** the photo never passes through or sits on the API server.
**Priority:** Must
**BRD refs:** CAN-03, SPA-04, R-03, §11 /uploads/presign
**Acceptance criteria:**
- Given a TA selects a JPEG or PNG of up to 5 MB, when the UI calls `POST /uploads/presign` for a reference photo, then the API returns an upload URL valid for 5 minutes and a random object key with no personal data in it.
- Given a file that is not JPEG/PNG or is over 5 MB, when presign is requested, then the API returns 422; the client also blocks the file before requesting.
- Given the URL is older than 5 minutes, when the browser uploads, then storage rejects it and the UI asks for a new URL.
- Given a Security user, when they request a presign for a reference photo, then the API returns 403 (Security may only presign gate photos, owned by 06-security-gate-check-in).

### US-04-03 Process and store the reference photo safely
**As an** HR/Legal stakeholder, **I want** reference photos resized, stripped of metadata and kept in private, encrypted storage, **so that** a photo leak is unlikely and exposes as little as possible.
**Priority:** Must
**BRD refs:** CAN-03, SPA-04, SPA-06, R-03, NFR-09
**Acceptance criteria:**
- Given an uploaded photo larger than 1024 px on its longest side, when processing runs, then the stored image is at most 1024 px on its longest side with aspect ratio kept.
- Given an uploaded photo with EXIF data (for example GPS location, camera model), when processing runs, then the stored image has no EXIF metadata.
- Given a file whose content is not a valid JPEG or PNG, when processing runs, then it is rejected, the object is deleted and TA is asked to upload again.
- Given the photo bucket, when anyone requests an object without a valid pre-signed URL, then access is denied; objects are encrypted at rest.

### US-04-04 Store only ID type and last 4
**As an** HR/Legal stakeholder, **I want** the system to accept only the ID type and last 4 of a candidate's ID, **so that** full government ID numbers are never held.
**Priority:** Must
**BRD refs:** CAN-04, SPA-05, §15 constraint
**Acceptance criteria:**
- Given the candidate form, when TA types in the ID field, then it accepts at most 4 characters and is labelled "last 4".
- Given an API request with `id_last4` longer than 4 characters (for example a 12-digit number), when it reaches `POST /candidates` or `PATCH /candidates/:id`, then it returns 422; the value is not truncated, stored or written to logs.
- Given the database schema, when it is reviewed, then `candidates` has no column for a full ID number and `id_last4` cannot hold more than 4 characters.

### US-04-05 Detect duplicates and reuse an existing candidate
**As a** TA, **I want** to be told when a candidate with the same email and phone already exists, **so that** I reuse the record instead of creating a duplicate.
**Priority:** Must
**BRD refs:** CAN-02, §10 unique index on candidates (email, phone)
**Acceptance criteria:**
- Given a candidate exists with email and phone X, when TA submits a new candidate with the same email and phone, then the API returns 409 with the existing candidate's id, name and masked contact, and no new row is created.
- Given the 409, when the UI shows it, then TA can choose "use existing" and continue scheduling with that candidate.
- Given email case or spacing differs (for example `A@x.com ` vs `a@x.com`) or the phone is written in a different format, when the candidate is submitted, then the values are normalised before the check and the duplicate is still found.
- Given two identical create requests at the same time, when both run, then the unique index on `(email, phone)` lets only one succeed.

### US-04-06 Search candidates when scheduling
**As a** TA, **I want** to search candidates by name, email or phone, **so that** I can find a returning candidate quickly.
**Priority:** Should
**BRD refs:** CAN-06, NFR-01, §11 /candidates?search=
**Acceptance criteria:**
- Given existing candidates, when TA calls `GET /candidates?search=` with part of a name, email or phone, then matching candidates are returned (case-insensitive) with name, email, phone, ID type, ID last 4 and photo (5-minute pre-signed URL).
- Given no match, when TA searches, then an empty list is returned and the form offers "create new candidate".
- Given a non-TA user, when they call `GET /candidates?search=`, then the API returns 403.
- Given 50 concurrent users, when searches run, then 95% respond in under 300 ms.

### US-04-07 Edit a candidate until first check-in
**As a** TA, **I want** to correct a candidate's details before they first check in, **so that** the record is right when Security verifies them.
**Priority:** Should
**BRD refs:** CAN-05, SPA-10, NFR-17
**Acceptance criteria:**
- Given none of the candidate's visits has reached Checked in, when TA edits name, email, phone, ID type, ID last 4 or replaces the photo, then the change is saved and logged with actor, time and before/after values.
- Given any of the candidate's visits has reached Checked in, when TA tries to edit, then the API returns 409 and nothing changes.
- Given TA changes email or phone to a pair that belongs to another candidate, when saving, then the API returns 409 (duplicate).
- Given the photo is replaced, when the new photo is processed, then `photo_key` points to the new object and the old object is deleted.

### US-04-08 View the reference photo through short-lived URLs
**As a** Security user, **I want** to see the candidate's reference photo at the gate, **so that** I can compare it with the live gate photo.
**Priority:** Must
**BRD refs:** SPA-04, R-03, §3 role matrix, §12 (reports never show photos)
**Acceptance criteria:**
- Given an allowed viewer (TA, Security in the same location, an interviewer on the candidate's slot, Admin), when the API returns a candidate or visit with a photo, then it includes a pre-signed GET URL valid for 5 minutes.
- Given the URL is older than 5 minutes, when it is opened, then storage denies access.
- Given a user not allowed to see that candidate (for example an interviewer not on any of the candidate's slots, or Security of another location), when they request the candidate, then no photo URL is issued (403).
- Given any report or CSV export, when it is generated, then it contains no photos or photo URLs.
