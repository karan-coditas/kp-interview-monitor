# 06 Security Gate Check-in — Flow

## What this module is

This module is the Security console at the gate: the "Today's queue" board (Expected → Arrived → In interview → Overtime → Checked out) with search for drive days of up to 50 visits, opening a visit by QR scan or search, the check-in window (opens 30 min before the first slot, configurable) with an override reason for early arrivals, marking the candidate arrived with a live gate photo, comparing the reference photo with the live photo and the ID's last 4 digits, and approving (Checked in, common visitor badge handed over) or denying with a reason. It also records the candidate's privacy-notice confirmation at check-in and rate-limits QR lookup. It does not own starting a slot ("Send to cabin"), timers or the alerts panel (see 07-time-slot-engine-and-extensions), the next-candidate queue or check-out (see 08-lobby-queue-and-check-out), or notification delivery (see 09-notifications-and-real-time). The photo match is always a human decision; the system never auto-approves entry.

## Actors

- Security (gate staff, own location only)
- Candidate (shows the invite QR and photo ID, confirms the privacy notice)
- TA owner (receives arrival and denial notifications)
- Admin (receives denial notifications)
- System: API (`/visits`, `/visits/lookup`, `/visits/:id/arrive`, `/visits/:id/verify`, `/uploads/presign`), object storage (photos via pre-signed URLs), Socket.IO, desk webcam and optional USB QR scanner

## Main flow

```mermaid
flowchart TD
    Board(["Security home: Today's queue board"]) --> Find{"How is the visit found?"}
    Find -->|"QR scan (webcam or USB scanner)"| Lookup["GET /visits/lookup?qr= (rate limited)"]
    Find -->|"Search by name or phone"| Search["Pick the card from the board"]
    Lookup --> Valid{"Token valid, today, own location, visit Scheduled?"}
    Valid -->|No| QrErr["Clear error: unknown, cancelled, wrong date, or visit not in Scheduled"]
    Valid -->|Yes| Drawer["Open check-in drawer"]
    Search --> Drawer
    Drawer --> Window{"Now within check-in window (first slot start - 30 min)?"}
    Window -->|"No, too early"| Override["Warning shown; Security enters override reason"]
    Window -->|Yes| Camera["Capture live gate photo with desk camera"]
    Override --> Camera
    Camera --> Upload["POST /uploads/presign, browser uploads photo to private bucket"]
    Upload --> Arrive["POST /visits/:id/arrive with photo key (and override reason if any)"]
    Arrive --> Arrived["Visit Arrived; gate_photos row; event logged; visit.arrived to TA owner"]
    Arrived --> Compare["Drawer shows reference photo beside live photo, plus ID type and last 4"]
    Compare --> Record["Security records photo match or no match, and ID check"]
    Record --> Decide{"Security decision"}
    Decide -->|Approve| Consent{"Candidate confirmed privacy notice?"}
    Consent -->|Yes| Approve["POST /visits/:id/verify approve: Checked in; badge handed over and consent recorded"]
    Consent -->|No| Hold["Cannot approve until confirmed (see Open questions)"]
    Decide -->|Deny| Deny["POST /visits/:id/verify deny with reason from list plus free text"]
    Approve --> Lobby(["Card moves on the board; candidate waits in lobby (module 08)"])
    Deny --> Denied(["Visit Denied; visit.denied to TA owner and Admin"])
```

## Alternate and exception flows

1. Unknown or malformed QR token: lookup returns a problem detail; the drawer shows "QR not recognised" and offers search instead.
2. QR of a cancelled visit, a rescheduled visit's old token, or a token for another date: clear error naming the reason; no visit is opened for check-in.
3. Visit already Arrived, Checked in, Denied or No-show: the drawer shows the current status; arrive returns 409. A Denied visit cannot be checked in again the same day without a new visit by TA (BR-07). A No-show visit needs TA action (BR-08; see 05-visit-scheduling-and-invitations).
4. Early arrival (before first slot start − check-in window): warning; arrive without an override reason returns 422.
5. QR of a visit at another location: 403, logged.
6. Too many lookups from one user or desk in a short time: 429; the console shows a retry message.
7. Verify called on a visit not in Arrived, or called twice at once from two screens: 409 for the second call.
8. Camera unavailable or permission refused: Security cannot mark arrived (gate photo is mandatory under SEC-05); the console shows how to fix camera access (see Open questions).
9. Deny without a reason: 422.

## State transitions touched

- Visit: Scheduled → Arrived (Security, arrive with gate photo).
- Visit: Arrived → Checked in (Security, approve).
- Visit: Arrived → Denied (Security, deny with reason).
- Slots: none (starting a slot is in 07-time-slot-engine-and-extensions).

## Dependencies

- Called by the Security board; reads visits and slots created by 05-visit-scheduling-and-invitations (`qr_token`, slots, cabin, times).
- Reads the reference photo, ID type and ID last 4 from 04-candidate-management (view via 5-minute pre-signed URLs).
- Calls 03-visit-lifecycle-and-audit-trail for transition checks and `visit_events` rows (arrive, approve, deny, override reason, consent).
- Calls 09-notifications-and-real-time to emit `visit.arrived` (TA owner) and `visit.denied` (TA owner, Admin), and `visit.updated` to Security and Admin; stored notifications for offline users.
- Reads the per-location check-in window (default 30 min, 0–120) and time zone from 11-administration-settings-and-data-retention.
- Hands off to 07-time-slot-engine-and-extensions (Send to cabin, In interview and Overtime columns, alerts panel) and 08-lobby-queue-and-check-out (waiting queue, check-out, Checked out column).
- Uses 02-authentication-and-access-control for Security role and location scoping, and the shared-device idle lock (SPA-14).
- Uses 01-platform-and-deployment for object storage, rate limiting and the server time offset.
- Owns table: `gate_photos` (id, visit_id, photo_key, captured_by, captured_at, match_result); writes `visits.check_in_at` and `visits.deny_reason`.
- Owns APIs: `GET /visits/lookup?qr=`, `POST /visits/:id/arrive`, `POST /visits/:id/verify`; uses `GET /visits?date=` for the board and `POST /uploads/presign` for the gate photo.
- Owns events (emitted through module 09): `visit.arrived`, `visit.denied`.

## BRD references

SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-06, SEC-07, SEC-08, SEC-09, SEC-10, BR-06, BR-07, SPA-04, SPA-05, SPA-07, SPA-11, AUTH-07, NFR-01, NFR-03, NFR-10, UAT-06, UAT-07, UAT-08, UAT-18, A-01, A-04, R-02, BO-2

## Open questions

1. SEC-01 lists five board columns but no column for Checked in (waiting in lobby), Denied, No-show or Cancelled. This doc assumes Checked in visits stay in the Arrived column with a "Checked in" chip, and Denied, No-show and Cancelled are hidden behind a filter. Confirm with the Security lead and module 08.
2. Can Security approve when the photo is recorded as "no match" or the ID check fails? BR-06 makes it a human decision; the §5 diagram only names "ID check fails" as a deny path. This doc requires both checks to be recorded before either action, and does not block approve.
3. The deny reason list (SEC-08 "from a list plus free text") is not defined. Proposed starting list: photo mismatch, ID mismatch, no photo ID, wrong date, other. Needs Security lead sign-off; it feeds RPT-09.
4. What happens if the candidate refuses to confirm the privacy notice? SEC-07 and SPA-07 record the confirmation but say nothing about refusal. This doc blocks approve without it.
5. BR-07 says a denied candidate needs a new visit from TA to enter the same day, but the unique index on `visits (candidate_id, visit_date)` for non-cancelled visits blocks a second visit that day. Same issue raised in 05-visit-scheduling-and-invitations.
6. No fallback is defined when the desk camera fails (A-04 assumes it works). Is check-in blocked, or can Security record a reason and skip the gate photo?
7. Rate-limit values for `/visits/lookup` (SPA-11) are not set. Proposed: per user, for example 30 lookups per minute; confirm with InfoSec.
8. Board search: §11 has no search parameter on `GET /visits`. This doc assumes the board loads the day's list (up to 50) and filters in the browser. Confirm, or add `search=` to the API.
