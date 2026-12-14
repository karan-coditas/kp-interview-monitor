# 12 Reporting and Admin Dashboard — Flow

## What this module is

This module gives the Admin the Dashboard: live KPI tiles, trend widgets RPT-01 to RPT-09, filters, drill-down from a tile to the visit list behind it, metric-definition tooltips and CSV exports. It is read-only and owns no tables. It owns the reporting materialised view over `visit_events` (refreshed every 5 minutes), its refresh job, the `GET /admin/metrics` and `GET /admin/exports/:report.csv` endpoints, and the throttled `metrics.tick` event. It does not own the event log or the visit timeline it opens on drill-down (see 03-visit-lifecycle-and-audit-trail), the socket gateway and rooms (see 09-notifications-and-real-time), feedback data (see 10-interviewer-portal-and-feedback), or locations, cabins and retention (see 11-administration-settings-and-data-retention).

## Actors

- Admin: views the dashboard, filters, drills down and exports CSV.
- API (NestJS): serves `/admin/metrics` and CSV exports; computes live tiles from current visit and slot state.
- Worker (BullMQ): refreshes the materialised view every 5 minutes.
- Socket.IO gateway: pushes `metrics.tick` to the `admin` room every 10–30 s.
- TA, Security, Interviewer: no access (see Open questions on TA own-visit reports).

## Main flow

```mermaid
flowchart TD
    S1(["Admin opens Dashboard"]) --> G1{"Role is Admin?"}
    G1 -->|No| E1["403 and attempt logged"]
    G1 -->|Yes| F1["Apply filters: date range, location, TA owner, position"]
    F1 --> M1["GET /admin/metrics with filters"]
    M1 --> L1["Live tiles and overtime list from current visits and slots"]
    M1 --> T1["Trend widgets from materialised view over visit_events"]
    L1 --> D1["Render tiles, charts and metric tooltips in location time zone"]
    T1 --> D1
    D1 --> J1(["Socket join admin room"])
    J1 --> K1["metrics.tick every 10-30 s refreshes live tiles"]
    K1 --> D1
    D1 --> A1{"Admin action?"}
    A1 -->|"Change filters"| F1
    A1 -->|"Click a tile"| V1["Visit list behind the tile (names shown to Admin only here)"]
    V1 --> V2["Open visit event timeline (03 module)"]
    A1 -->|"Export CSV"| X1["GET /admin/exports/:report.csv with the same filters"]
    X1 --> X2["CSV without photos, ID fields or contact details"]
    R1(["Worker every 5 min"]) --> R2["Refresh materialised view concurrently"]
    R2 --> T1
```

## Alternate and exception flows

1. Non-Admin calls `/admin/metrics` or `/admin/exports/:report.csv`, or joins the `admin` socket room: 403 or join refused; attempt logged (AUTH-07).
2. Invalid filters (from after to, unknown location, unknown report name): 422 problem details; unknown report returns 404.
3. Socket disconnected: tiles show the time of the last update; on reconnect the client refetches `/admin/metrics` (REST is the source of truth).
4. Materialised view refresh fails or is late: trend widgets keep the last refreshed data and show its "as of" time; the failure is logged and alerted.
5. Filter returns no data: widgets show an empty state, not zero rates (a rate with a zero denominator is shown as "no data").
6. Candidate anonymised by retention: the visit still counts in every metric; drill-down shows the anonymised name.

## State transitions touched

None. The module only reads visit, slot and event data.

## Dependencies

- Owns: the reporting materialised view over `visit_events` and its 5-minute refresh job; `GET /admin/metrics?from=&to=&location=` (plus TA owner and position filters); `GET /admin/exports/:report.csv` for visits, slots, extensions, feedback status and denied entries; the `metrics.tick` event to the `admin` room.
- Reads: `visit_events`, `visits`, `interview_slots`, `extensions` (03, 05, 07, 08), `feedback` (10), `rooms` and `locations` time zone (11), `users` for TA owner and interviewer names (02).
- Calls: `/admin/events?visitId=` timeline in 03-visit-lifecycle-and-audit-trail for drill-down; Socket.IO gateway and Redis adapter in 09-notifications-and-real-time; role guard in 02-authentication-and-access-control.
- Called by: Admin UI only.

## BRD references

RPT-01, RPT-02, RPT-03, RPT-04, RPT-05, RPT-06, RPT-07, RPT-08, RPT-09, §12 common reporting requirements, §11 `/admin/metrics`, `/admin/exports/:report.csv`, `metrics.tick`, BO-2, BO-3, BO-4, BO-5, BO-7, BR-11, AUTH-07, SPA-05, NFR-01, NFR-02, NFR-08, NFR-09, UAT-15, UAT-17

## Open questions

1. §3 gives TA "Dashboard, reports, audit log: own visits", but §11 makes `/admin/metrics` and exports Admin-only and §12 describes only the Admin dashboard. Confirm whether TA gets an own-visits report view in v1.
2. §12 says candidate names appear only in drill-down lists for Admin. Confirm that CSV exports leave out candidate name, email and phone (assumed here) or may include names.
3. On-time start (RPT-03): does a slot started early count as on time? Assumed yes (actual start no later than scheduled start + 5 min).
4. Lobby wait (RPT-04): measured from the Arrived event to the first slot start only, or also the waits between rounds? Assumed first slot only.
5. No-show rate (RPT-06): is "scheduled" all visits for the period, or excluding Cancelled? Assumed Cancelled excluded.
6. Feedback SLA (RPT-08): counted per slot (all panel members submitted) or per interviewer per slot? And is 24 h fixed or the configurable overdue setting (1–72 h)? Assumed per interviewer per slot, using the overdue setting (default 24 h).
7. Overrun by TA (RPT-05): grouped by the visit's TA owner or by the TA who extended (`extensions.extended_by`)? Assumed TA owner, matching the TA owner filter.
8. BO-2 (median gate check-in under 2 min; 100% of entries verified against a reference photo) and BO-3's "100% of overruns alert within 1 minute" have no §12 widget. Confirm whether to add widgets or measure them from logs and monitoring.
9. §11 defines `/admin/metrics?from=&to=&location=` only. TA owner and position filters, and a drill-down list endpoint that returns the visits behind a tile, need to be added to the API contract.
10. Percentile method for median and P90 is not defined. Assumed PostgreSQL `percentile_cont` (linear interpolation).
