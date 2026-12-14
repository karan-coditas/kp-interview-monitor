# 02 Authentication and Access Control — User Stories

Stories for sign-in, sessions, user onboarding and role- and location-scoped access; SPA items carry no MoSCoW in the BRD and are marked Must.

### US-02-01 Sign in with Google Workspace
**As a** staff user (TA, Interviewer, Security, Admin), **I want** to sign in with my company Google account, **so that** I do not need another password and company MFA protects my access.
**Priority:** Must
**BRD refs:** AUTH-01, SPA-02, A-05, UAT-02
**Acceptance criteria:**
- Given an account on the company Workspace domain, when I complete Google sign-in, then `GET /auth/google/callback` validates the ID token (state, nonce, `hd` claim) and starts a session.
- Given a personal Gmail or other-domain account, when it tries to sign in, then it is rejected with a clear message, no `users` row is created, and the attempt is logged.
- Given IVMS, when anyone looks for another way in, then there is no local password sign-in or external user account.
- Given a deactivated user, when they complete Google sign-in, then access is refused with a clear message.

### US-02-02 First sign-in waits for access
**As a** new staff member, **I want** my account created automatically the first time I sign in, with a clear "waiting for access" page, **so that** I know an Admin must give me a role before I can work.
**Priority:** Must
**BRD refs:** AUTH-02, SPA-01, UAT-01
**Acceptance criteria:**
- Given a company-domain user with no `users` row, when they sign in for the first time, then a user is created with name and email from Google, no role and no location.
- Given a user with no role, when they open the app, then they see only the "waiting for access" page.
- Given a user with no role, when they call any API other than `/me` and `/auth/*`, then the API returns 403.
- Given the Admin then assigns the TA role, when the user signs in again or refreshes the session, then they see the TA home.

### US-02-03 Admin manages users, roles and locations
**As an** Admin, **I want** to give each user exactly one role and one location and to deactivate or reactivate users, **so that** every person has only the access their job needs.
**Priority:** Must
**BRD refs:** AUTH-03, ADM-01, ADM-06, SPA-01, UAT-01
**Acceptance criteria:**
- Given the Users screen (`/admin/users`), when the Admin opens it, then it lists users with name, email, role, location and active status, including users waiting for access.
- Given a user, when the Admin assigns a role, then it must be exactly one of Admin, Security, TA or Interviewer, plus one location; anything else is rejected with 422.
- Given an active user, when the Admin deactivates them, then they can no longer sign in or refresh a session; reactivating restores access with the same role and location.
- Given any change to a user, when it is saved, then it is written to `admin_audit_log` with actor, time and before/after values.
- Given a non-Admin, when they call `/admin/users`, then the API returns 403.

### US-02-04 Secure sessions with short-lived tokens
**As a** staff user, **I want** my session kept alive securely in the background, **so that** I stay signed in while working without exposing tokens to scripts or other sites.
**Priority:** Must
**BRD refs:** AUTH-04, SPA-03
**Acceptance criteria:**
- Given a successful sign-in, when the session starts, then the API issues an access JWT valid for 15 minutes and a refresh token in an httpOnly, Secure, SameSite=Strict cookie.
- Given an expired access token, when the client calls `POST /auth/refresh` with a valid refresh cookie, then it gets a new access token and a new refresh token, and the old refresh token stops working (rotation).
- Given a refresh token that was already used, when it is presented again, then the API returns 401 and the session ends.
- Given a state-changing request (POST, PATCH, PUT, DELETE), when it arrives without a valid CSRF token, then it is rejected.

### US-02-05 Sign out
**As a** staff user, **I want** to sign out, **so that** nobody else can use my session on a shared device.
**Priority:** Must
**BRD refs:** AUTH-04, SPA-03
**Acceptance criteria:**
- Given a signed-in user, when they click sign out, then `POST /auth/logout` revokes the refresh token and clears the refresh cookie.
- Given a signed-out session, when the old refresh cookie or access token is replayed after its expiry, then the API returns 401.
- Given sign-out, when it completes, then the app returns to the sign-in page and no candidate data remains on screen.

### US-02-06 Know who I am and the server time
**As a** staff user, **I want** the app to load my role, location and the server time on start, **so that** I see the right menus and countdowns use the server clock.
**Priority:** Must
**BRD refs:** AUTH-07, SPA-01, §11 `/me`, BR-11
**Acceptance criteria:**
- Given a valid session, when the app calls `GET /me`, then it returns the user's id, name, email, role, location and current server time.
- Given the `/me` response, when the app renders, then menus and routes match the role (TA, Interviewer, Security, Admin); a user without a role gets the "waiting for access" page.
- Given the server time in `/me`, when the client computes its clock offset, then countdowns elsewhere use server time, not the browser clock.

### US-02-07 Role-scoped access on every endpoint and route
**As an** Admin, **I want** every API endpoint and UI route to allow only the roles in the permission matrix, **so that** users cannot perform actions outside their job, even by calling the API directly.
**Priority:** Must
**BRD refs:** AUTH-07, SPA-01, §3 role permission matrix
**Acceptance criteria:**
- Given each endpoint in §11, when it is called by a role not listed for it, then the API returns 403 problem details and logs the attempt with user, endpoint and time.
- Given the matrix, when roles call action endpoints, then only Security can arrive, verify, start, end and check out; only TA can create, edit, cancel visits and extend slots (+15 min); only Interviewers can submit feedback; only Admin can use `/admin/*`.
- Given a UI route for another role, when a user opens it, then the route guard shows a "no access" page.
- Given a new endpoint, when it has no explicit role rule, then access is denied by default (least privilege).

### US-02-08 Location and ownership scoping
**As a** Security user, **I want** to see only my own location's visits, and TA and Interviewers only their own records, **so that** personal data is shown only to people who need it.
**Priority:** Must
**BRD refs:** AUTH-07, SPA-01, §3 role permission matrix
**Acceptance criteria:**
- Given a Security user at location A, when they request visits, queue items or slots of location B, then the API returns 403 (or excludes them from lists) and logs the attempt.
- Given a TA, when they read or change a visit they do not own, then the API returns 403, except where the matrix allows wider read access.
- Given an Interviewer, when they read slots or feedback, then only slots they are assigned to are returned.
- Given an Admin, when they read visits, then all visits are visible (read-only for visit changes).

### US-02-09 Inactivity sign-out
**As an** Admin, **I want** idle sessions to end after a set time per role (Security desk vs other roles), **so that** an unattended screen does not leave candidate data open.
**Priority:** Must
**BRD refs:** AUTH-05, §7 inactivity settings
**Acceptance criteria:**
- Given a TA, Interviewer or Admin with the default setting, when there is no activity for 30 minutes, then the session ends and the user returns to sign-in.
- Given a Security user with the default setting, when there is no activity for 12 hours, then the session ends; before that the desk stays signed in for the shift.
- Given the Admin changes the settings, when values are saved, then they must be within 1–12 h (security desk) and 5–240 min (other roles), and new values apply to sessions from then on.
- Given the client is closed while idle, when the user returns after the idle period, then the server refuses the refresh and requires sign-in.

### US-02-10 Security desk locks on idle
**As a** Security user, **I want** the desk screen to lock when idle and hide photos, **so that** visitors in the lobby cannot see candidate photos on an unattended screen.
**Priority:** Must
**BRD refs:** SPA-14, NTF-04
**Acceptance criteria:**
- Given the security console, when the desk is idle for the lock period, then a lock screen covers the console and no reference or gate photos are visible or kept in the page.
- Given the lock screen, when the Security user unlocks it, then the console returns to the same view with live data refreshed.
- Given the lock screen is shown, when overtime or expiry alerts arrive, then the alert sound still plays (photos stay hidden).

### US-02-11 Recent sign-in for admin configuration changes
**As an** Admin, **I want** configuration changes to require a sign-in within the last 15 minutes, **so that** an unattended Admin session cannot be used to change users or rules.
**Priority:** Should
**BRD refs:** AUTH-06
**Acceptance criteria:**
- Given an Admin whose last Google sign-in was more than 15 minutes ago, when they save a configuration change (users, cabins, rules, templates), then the API refuses it with a problem detail asking for re-authentication.
- Given that refusal, when the Admin re-signs in with Google, then they return to the same screen and the change can be saved.
- Given a sign-in within the last 15 minutes, when the Admin saves a change, then it is accepted without a prompt.

### US-02-12 Rate-limited sign-in endpoints
**As a** DevOps engineer, **I want** the `/auth/*` endpoints rate-limited, **so that** brute-force and token-abuse attempts are slowed and visible.
**Priority:** Must
**BRD refs:** SPA-11
**Acceptance criteria:**
- Given a client calling `/auth/google`, `/auth/google/callback` or `/auth/refresh` above the configured limit, when the limit is reached, then the API returns 429 problem details.
- Given the limit is hit, when it happens, then the event is logged with client address and endpoint.
- Given the window has passed, when the client calls again, then requests are accepted.
