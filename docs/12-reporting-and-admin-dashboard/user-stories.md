# 12 Reporting and Admin Dashboard — User Stories

Stories for the Admin dashboard widgets, filters, drill-down, tooltips and CSV exports. The §12 common reporting requirements have no MoSCoW in the BRD; they are treated as Must here.

### US-12-01 See live counts for today

**As an** Admin, **I want** live tiles for expected today, in lobby, in interview, overtime and checked out, **so that** I know what is happening in the office right now.
**Priority:** Must
**BRD refs:** RPT-01, BO-7, §11 `metrics.tick`, UAT-15
**Acceptance criteria:**
- Given today's visits, then Expected = Scheduled visits not yet arrived, In lobby = Arrived or Checked in and not in a slot, In interview = slot In interview, Overtime = slot Overtime, Checked out = visits checked out today.
- Given a state change (for example Security checks out a visit), when the next `metrics.tick` arrives, then the tiles update without a page reload, no more than 30 s after the change.
- Given a burst of state changes, then `metrics.tick` is sent to the `admin` room no more often than every 10 s.
- Given the tiles, then they hold counts only, with no candidate names or photos.

### US-12-02 See overtime slots live

**As an** Admin, **I want** a live list of slots past their end time with minutes over, **so that** I can follow up on overruns.
**Priority:** Must
**BRD refs:** RPT-02, SLT-03, SLT-11, BO-3
**Acceptance criteria:**
- Given a slot in Overtime, then the list shows cabin, round, TA owner, scheduled end time and minutes over, computed from server time.
- Given TA extends the slot or Security ends it, then it leaves the list on the next refresh.
- Given the list, then candidate names appear only after drilling down to the visit list.

### US-12-03 Track on-time start rate

**As an** Admin, **I want** a trend of the share of slots started within 5 minutes of schedule, **so that** I can see whether we meet the 80% on-time target.
**Priority:** Must
**BRD refs:** RPT-03, BO-3
**Acceptance criteria:**
- Given started slots in the period, then rate = slots with `actual_start_at` no later than `start_at` + 5 min ÷ slots started, shown as a daily trend line.
- Given 4 slots started at +3, +5, +6 and −2 min, then the rate is 75%.
- Given slots never started (No-show, Cancelled, Denied visits), then they are not in the denominator.

### US-12-04 Track lobby wait

**As an** Admin, **I want** median and 90th-percentile lobby wait, **so that** I can see how long candidates sit between arrival and interview.
**Priority:** Must
**BRD refs:** RPT-04
**Acceptance criteria:**
- Given visits in the period, then wait = minutes from the Arrived event to the first slot's actual start, and the widget shows median and P90 as daily trend lines.
- Given waits of 5, 10, 15, 20, 30, 40, 50, 60, 70 and 100 min, then median is 35 and P90 is 73 (linear interpolation).
- Given a visit that arrived but never started a slot, then it is left out of the wait figures.

### US-12-05 Track overruns and extensions

**As an** Admin, **I want** the share of slots extended and the count of 15-minute extensions, overall and by TA, **so that** I can spot who overruns and how often.
**Priority:** Must
**BRD refs:** RPT-05, BO-4, BR-05
**Acceptance criteria:**
- Given 10 ended slots where 3 had extensions (one extended twice), then share extended = 30% and extension count = 4.
- Given the widget, then it shows a trend line over the period and a bar per TA owner.
- Given each extension, then it is counted from the `extensions` rows, each worth 15 min.

### US-12-06 Track no-show rate

**As an** Admin, **I want** the no-show rate by day and by TA owner, **so that** I can see where candidates drop off.
**Priority:** Must
**BRD refs:** RPT-06, VIS-10
**Acceptance criteria:**
- Given 20 visits for a day with 2 No-show and 1 Cancelled, then the rate is 2 ÷ 19 = 10.5% (Cancelled left out, see Open questions).
- Given the widget, then it shows bars by day and bars by TA owner.
- Given the TA owner filter, then only that TA's visits count.

### US-12-07 See cabin utilisation

**As an** Admin, **I want** a heatmap of booked versus actual minutes per cabin per day, **so that** I can see whether 5 cabins are enough.
**Priority:** Should
**BRD refs:** RPT-07
**Acceptance criteria:**
- Given a cabin with a 60-min booked slot that ran 75 min after one extension, then that day shows 60 booked and 75 actual minutes.
- Given the period, then the heatmap shows one row per active or used cabin and one column per day.
- Given days are grouped, then the day boundary uses the location time zone.

### US-12-08 Track feedback SLA and overdue feedback

**As an** Admin, **I want** the share of slots with feedback within 24 hours and a list of overdue feedback by interviewer, **so that** we reach the 90% feedback target.
**Priority:** Must
**BRD refs:** RPT-08, BO-5, FBK-06, UAT-17
**Acceptance criteria:**
- Given 10 interviewer-slot pairs where 9 submitted within 24 h of slot end, then the tile shows 90%.
- Given feedback still pending 24 h after slot end, then the interviewer appears on the overdue list with the slot and hours overdue.
- Given the interviewer then submits, then they leave the overdue list on the next refresh.

### US-12-09 Review denied entries

**As an** Admin, **I want** a table of denied entries with counts and reasons, **so that** I can see why candidates are turned away.
**Priority:** Should
**BRD refs:** RPT-09, SEC-08
**Acceptance criteria:**
- Given Denied visits in the period, then the table shows the count per deny reason and the total.
- Given a row, when the Admin clicks it, then the visit list for that reason opens.
- Given the table, then it never shows photos or ID details.

### US-12-10 Filter every view

**As an** Admin, **I want** to filter all widgets by date range, location, TA owner and position, **so that** I can answer specific questions.
**Priority:** Must
**BRD refs:** §12 common reporting requirements, BR-11
**Acceptance criteria:**
- Given any filter change, then every widget, drill-down list and CSV export uses the same filters.
- Given a date range, then dates are read in the location time zone (a slot at 23:30 IST on 1 March counts on 1 March, not on the UTC day).
- Given "from" after "to", then the API returns 422.

### US-12-11 Drill down from a tile to a visit timeline

**As an** Admin, **I want** to click any tile or chart and see the visits behind it, then open one visit's event timeline, **so that** I can check the facts behind a number.
**Priority:** Must
**BRD refs:** §12 common reporting requirements, ADM-05
**Acceptance criteria:**
- Given a tile showing N, when the Admin clicks it, then a visit list with exactly N rows opens, using the current filters.
- Given the visit list, then it shows candidate name, position, TA owner, date and status (names only here, for Admin).
- Given a visit in the list, when the Admin opens it, then the full event timeline with actor, time and before/after values is shown.

### US-12-12 Read metric definitions

**As an** Admin, **I want** a tooltip on every widget with the metric definition, **so that** everyone reads the numbers the same way.
**Priority:** Must
**BRD refs:** §12 common reporting requirements
**Acceptance criteria:**
- Given any widget, when the Admin hovers or focuses its info icon, then the tooltip shows numerator, denominator or unit, and time basis.
- Given keyboard-only use, then the tooltip can be opened and read (WCAG 2.1 AA, NFR-11).
- Given the trend widgets, then they show the "as of" time of the last materialised view refresh.

### US-12-13 Export reports as CSV without personal data

**As an** Admin, **I want** CSV exports of visits, slots, extensions, feedback status and denied entries, **so that** I can analyse data outside the app without leaking personal data.
**Priority:** Must
**BRD refs:** §12 common reporting requirements, §11 `/admin/exports/:report.csv`, SPA-05, NFR-08, NFR-09
**Acceptance criteria:**
- Given each of the 5 reports, when the Admin exports with filters, then a CSV downloads whose row count matches the drill-down list for the same filters.
- Given any export, then it contains no photos or photo keys, no ID type or digits, and no candidate email or phone; candidate name is left out unless Open question 2 decides otherwise.
- Given a cell value starting with `=`, `+`, `-` or `@`, then it is escaped so spreadsheets do not run it as a formula.
- Given a non-Admin user, then the export returns 403.

### US-12-14 Measure gate check-in for BO-2

**As an** Admin, **I want** the median time from arrival to check-in and the share of entries with a recorded photo match, **so that** we can measure the BO-2 gate targets.
**Priority:** Should (BO-2 has no §12 widget; see Open questions)
**BRD refs:** BO-2, SEC-05, SEC-06
**Acceptance criteria:**
- Given checked-in visits in the period, then median gate check-in = minutes from the Arrived event to the Checked in event, compared with the 2-minute target.
- Given approved entries, then the share with a recorded photo match result is shown against the 100% target.
- Given the measure, then it can be drilled down to the visits behind it.
