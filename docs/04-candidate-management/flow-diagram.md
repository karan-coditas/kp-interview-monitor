# 04 Candidate Management — Flow

## What this module is
This module lets TA create and find the candidates that visits are scheduled for. It owns the `candidates` table (full name, email, phone, ID type, ID last 4, reference photo key), duplicate detection on email + phone, candidate search, and the reference photo pipeline: a pre-signed upload URL to a private bucket, then resize to max 1024 px and EXIF strip. It enforces the rule that a full ID number is never accepted or stored. It does NOT own visits or invites (see 05-visit-scheduling-and-invitations), the gate photo and identity check at the desk (see 06-security-gate-check-in, which reuses `POST /uploads/presign` for gate photos), or retention, anonymisation and data subject requests (see 11-administration-settings-and-data-retention).

## Actors
- TA (searches, creates and edits candidates; uploads the reference photo).
- Security (views the reference photo and ID type + last 4 at the gate; uses the presign endpoint for gate photos only).
- Interviewer (views candidate name and photo for own slots, via 10-interviewer-portal-and-feedback).
- Admin (views candidate details and photos; no create or upload rights).
- Browser (uploads the photo straight to object storage with the pre-signed URL).
- API (`/candidates`, `/uploads/presign`), worker (image processing with sharp), PostgreSQL, S3-compatible object storage (MinIO locally).

## Main flow
TA finds or creates a candidate while scheduling a visit.

```mermaid
flowchart TD
    A["TA opens Schedule visit form"] --> B["Search by name, email or phone (GET /candidates?search=)"]
    B --> C{"Existing candidate found?"}
    C -- Yes --> C1["TA selects the candidate"]
    C -- No --> D["TA enters full name, email, phone, ID type, ID last 4"]
    D --> E["TA picks a reference photo"]
    E --> F{"JPEG or PNG and at most 5 MB?"}
    F -- No --> F1["Show error; pick another file"]
    F1 --> E
    F -- Yes --> G["POST /uploads/presign (purpose reference photo)"]
    G --> H["Browser PUTs photo to private bucket (URL valid 5 min)"]
    H --> I["POST /candidates with details and photo key"]
    I --> J{"Mandatory fields valid and ID is last 4 only?"}
    J -- No --> J1["422 validation error; nothing stored"]
    J -- Yes --> K{"Email + phone already on a candidate?"}
    K -- Yes --> K1["409 with the existing candidate; TA offered reuse"]
    K1 --> C1
    K -- No --> L["Insert candidates row"]
    L --> M["Worker checks the image, resizes to max 1024 px, strips EXIF"]
    M --> N["Processed photo stored encrypted in private bucket; raw upload deleted"]
    N --> Z["Candidate id used by 05-visit-scheduling-and-invitations"]
    C1 --> Z
```

## Alternate and exception flows
1. Wrong file type or size: the client blocks it, and `POST /uploads/presign` also returns 422 for a type other than `image/jpeg` / `image/png` or a size over 5 MB. The signed URL is bound to the declared content type and size, so a different file cannot be uploaded with it.
2. Pre-signed URL expired: the upload is attempted more than 5 minutes after presign; storage rejects it and the UI requests a new URL.
3. Photo key not valid on create: `POST /candidates` names a key that does not exist, was not issued to this user, or was issued for a gate photo. The API returns 422.
4. Uploaded file is not a real image (wrong magic bytes, cannot be decoded): processing fails, the object is deleted and TA is asked to upload the photo again.
5. Full ID number entered: an `id_last4` value longer than 4 characters is rejected with 422. It is never truncated or stored, and the request body is not logged.
6. Duplicate email + phone: the API returns 409 with the existing candidate (id, name, masked contact). TA picks "use existing". The unique index on `candidates (email, phone)` also blocks two concurrent creates.
7. Edit after first check-in: `PATCH /candidates/:id` on a candidate with any visit that has reached Checked in returns 409. Before that, edits are saved and logged with before/after values. Changing email or phone to a pair that already exists returns 409.
8. Wrong role: Security, Interviewer or Admin calling `POST /candidates`, or Security/Interviewer/Admin requesting a reference-photo presign, gets 403 and the attempt is logged.
9. Viewing a photo: API responses that include a candidate photo carry a pre-signed GET URL valid 5 minutes, issued only to a role allowed to see that candidate (TA, Security in the same location, the interviewer on the slot, Admin). Reports never include photos.

## State transitions touched
None. This module does not change visit or slot status. It reads whether any of the candidate's visits has reached Checked in to lock editing (CAN-05).

## Dependencies
- Called by: 05-visit-scheduling-and-invitations (search, create, reuse a candidate when creating a visit); 06-security-gate-check-in (reads the reference photo, ID type and last 4; calls `POST /uploads/presign` for gate photos); 10-interviewer-portal-and-feedback (candidate name and photo); 11-administration-settings-and-data-retention (retention job anonymises candidates and deletes photos; data subject export/anonymise, SPA-09).
- Calls: 02-authentication-and-access-control (role guards, AUTH-07); 03-visit-lifecycle-and-audit-trail (visit status for the edit lock; change logging); 01-platform-and-deployment (private bucket, server-side encryption, bucket versioning, MinIO locally).
- Owns: `candidates` table and its unique index on `(email, phone)`; `POST /candidates`, `GET /candidates?search=`, `PATCH /candidates/:id` (to be added to §11); `POST /uploads/presign`; the photo processing job (sharp: resize max 1024 px, EXIF strip); the shared Zod schemas for candidate input.

## BRD references
CAN-01, CAN-02, CAN-03, CAN-04, CAN-05, CAN-06, SPA-04, SPA-05, SPA-06, AUTH-07, NFR-01, NFR-09, R-03, §3 role matrix, §10 candidates and dedupe index, §11 /candidates and /uploads/presign, §15 constraint (full ID numbers never stored)

## Open questions
1. CAN-01 lists ID type and last 4 but makes only name, email, phone and photo mandatory. Security checks the ID last 4 at the gate (SEC-06). Should ID type and last 4 be mandatory?
2. The list of allowed ID types is not defined in the BRD (for example Aadhaar, PAN, passport, driving licence, voter ID).
3. "Last 4 digits": some Indian IDs (PAN, passport) end in letters. Should `id_last4` accept 4 alphanumeric characters or digits only?
4. CAN-05 requires candidate edits to be logged, but `visit_events` needs a `visit_id` and `admin_audit_log` is for admin changes. Where are candidate edits logged (especially for a candidate with no visit yet)? `PATCH /candidates/:id` is also missing from §11.
5. Dedupe is on the exact (email, phone) pair. A candidate with the same email but a new phone becomes a second record. Is a soft warning wanted for a match on email only or phone only? Phone normalisation format (e.g. E.164 with a default country code) also needs agreeing so the index works.
6. Photo processing: the BRD says photos never pass through the API and sharp does the resize and EXIF strip. This document assumes the worker processes the photo after upload. Confirm, and confirm what TA sees if processing fails after the candidate is saved.
7. `candidates` has no `location_id`. Assumed: candidates are shared across the company and any TA can search all of them.
8. Retention start date differs: BR-12 says "3 years from the visit date", while SPA-08 and §10 (candidates) say "3 years after the last visit". This affects when a candidate is anonymised (owned by 11-administration-settings-and-data-retention).
