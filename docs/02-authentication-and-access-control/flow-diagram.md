# 02 Authentication and Access Control — Flow

## What this module is

This module decides who can use IVMS and what each person can see and do. It owns Google Workspace SSO (OIDC, company domain only, no local passwords), sessions (15-minute JWT access tokens plus rotating refresh tokens in httpOnly cookies), user creation on first sign-in with no role, Admin management of each user's single role, single location and active status, and the role- and location-scoped guards applied to every API endpoint and UI route. It also owns inactivity sign-out, the idle screen lock on shared security desks, the recent re-login check for admin configuration changes, and rate limiting on `/auth/*`. It does not own the per-location settings screen where idle periods are edited (see 11-administration-settings-and-data-retention), the admin audit log as a whole (see 11-administration-settings-and-data-retention), the shared error format, logging and rate-limit middleware (see 01-platform-and-deployment), or delivery of missed alerts on next sign-in (see 09-notifications-and-real-time).

## Actors

- Staff user signing in: TA, Interviewer, Security, Admin
- New staff user with no role yet
- Admin (assigns role and location, activates or deactivates users)
- Google Workspace (OIDC identity provider; MFA policy inherited)
- IVMS web app (React route guards, idle timer)
- IVMS API (auth controller, JWT and role/location guards, rate limiter)

## Main flow

Sign-in, onboarding and an authorised request.

```mermaid
flowchart TD
    A["User opens IVMS"] --> B{"Valid session?"}
    B -->|Yes| M["GET /me: user, role, location, server time"]
    B -->|No| C["GET /auth/google: redirect to Google"]
    C --> D["User signs in at Google (Workspace MFA)"]
    D --> E["GET /auth/google/callback with code"]
    E --> F["Validate state, nonce, ID token"]
    F --> G{"Company Workspace domain (hd claim)?"}
    G -->|No| H["Reject with clear message; log attempt"]
    G -->|Yes| I{"User exists in users?"}
    I -->|No| J["Create user with no role, no location"]
    I -->|Yes| K{"User is active?"}
    J --> L["Issue 15-min access JWT + refresh token in httpOnly Secure SameSite=Strict cookie"]
    K -->|No| H
    K -->|Yes| L
    L --> M
    M --> N{"Role assigned?"}
    N -->|No| O["Show 'waiting for access' page"]
    O --> P["Admin assigns one role and one location"]
    P --> A
    N -->|Yes| Q["Route to role home (TA, Interviewer, Security, Admin)"]
    Q --> R["User calls an API endpoint"]
    R --> S{"Role allowed for endpoint?"}
    S -->|No| T["403 problem details; attempt logged"]
    S -->|Yes| U{"Resource in user's location and ownership scope?"}
    U -->|No| T
    U -->|Yes| V["Request handled by owning module"]
```

## Alternate and exception flows

1. **Access token expired.** The API returns 401; the client calls `POST /auth/refresh`; the server rotates the refresh token (old one invalidated) and issues a new 15-minute access token, then the client retries the request.
2. **Refresh token invalid, expired, reused or user deactivated.** `POST /auth/refresh` returns 401, the refresh cookie is cleared and the user is sent to sign-in.
3. **Inactivity.** No activity for the idle period (Security role: default 12 h, range 1–12 h; other roles: default 30 min, range 5–240 min) ends the session on the server and the client returns to sign-in.
4. **Security desk idle lock.** The shared security desk screen locks on idle and hides all candidate photos until the user unlocks it.
5. **Stale sign-in for admin change.** An Admin configuration change with a sign-in older than 15 minutes is refused with a problem detail asking for re-authentication; after re-signing in with Google the change is accepted.
6. **Too many auth attempts.** Calls to `/auth/*` above the rate limit return 429 problem details.
7. **User without a role calls an API** (other than `/me`, `/auth/*`): 403.
8. **Wrong UI route.** A user opening a route not allowed for their role sees a "no access" page; the API still enforces 403.
9. **Logout.** `POST /auth/logout` revokes the refresh token, clears the cookie and returns to the sign-in page.
10. **Role, location or active status changed by Admin.** The change applies at the user's next token refresh or sign-in (see Open questions).

## State transitions touched

None for visits or slots. User states: new (no role) → active with role and location → deactivated → reactivated (by Admin).

## Dependencies

- 01-platform-and-deployment: request pipeline, RFC 9457 errors, rate-limit middleware, structured logging, secrets for the Google OAuth client.
- 11-administration-settings-and-data-retention: supplies per-location inactivity settings and `locations`; receives user changes in `admin_audit_log`.
- 09-notifications-and-real-time: uses the authenticated user, role and location to join Socket.IO rooms (`loc:{id}:security`, `loc:{id}:ta`, `user:{id}`, `admin`) and to show unread notifications after sign-in.
- All business modules (03–12): call this module's guards for role checks (§3 permission matrix), location scoping and ownership scoping ("own visits", "own slots").
- Owns table: `users` (id, name, email, role, location_id, is_active).
- Owns APIs: `GET /auth/google`, `GET /auth/google/callback`, `POST /auth/refresh`, `POST /auth/logout`, `GET /me`, CRUD `/admin/users`.
- External: Google Workspace OIDC client registered by the Workspace admin with the allowed domain (§15 dependency).

## BRD references

AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05, AUTH-06, AUTH-07, ADM-01, SPA-01, SPA-02, SPA-03, SPA-11 (auth rate limit), SPA-14, §3 role permission matrix, §7 inactivity settings, §10 `users`, §11 `/auth/*` and `/me`, UAT-01, UAT-02, A-05

## Open questions

1. **AUTH-03 and ADM-01 duplicate user management.** Both say Admin manages role, location and active status. These docs treat them as one capability (US-02-03); confirm there is no difference in intent (for example, ADM-01 does not mention "exactly one role").
2. **SameSite value.** AUTH-04 says "SameSite" cookies; SPA-03 says `SameSite=Strict`. These docs use Strict for the refresh cookie. Confirm, and note that the short-lived OIDC `state`/`nonce` cookie set before the Google redirect must be `Lax`, or the cross-site callback will not receive it.
3. **Idle period per role or per location.** AUTH-05 says "configurable idle period per role"; §7 lists two per-location settings ("security desk" and "other roles"). Is the security-desk value tied to the Security role or to a device/desk? Can Admin set different values per role beyond these two?
4. **Screen lock vs sign-out on the security desk.** SPA-14 requires the desk screen to lock on idle and hide photos, but no lock timeout or unlock method (re-SSO, PIN) is given; the sign-out default is 12 h.
5. **Session and refresh-token storage.** SPA-03 requires rotating refresh tokens, which need server-side storage for rotation, reuse detection and revocation; §10 lists no sessions table. Decide between Redis and a new table.
6. **Effect of role change or deactivation on live sessions.** The BRD does not say whether a deactivated user is cut off at once or when the current 15-minute access token expires.
7. **Scope of "recent re-login".** AUTH-06 covers "Admin configuration changes"; the plan says "Admin actions". Does it include user management, CSV exports and data subject requests?
8. **First Admin bootstrap.** Every first sign-in gets no role, and §10 says Admin seeds users; how is the first Admin created in a new environment (seed script, environment variable)?
9. **Admin location scope.** Every user has one location, but the matrix gives Admin "All". Is Admin limited to its own location once more offices exist?
10. **Where denied access is logged.** AUTH-07 and UAT-02 require logging of unauthorised and rejected attempts; the BRD does not say whether this goes to application logs, `admin_audit_log` or a separate security log, or how long it is kept.
11. **Rate-limit thresholds** for `/auth/*` are not specified (SPA-11).
12. **CSRF mechanism.** SPA-03 requires CSRF protection on state-changing calls but does not name the method (for example, a double-submit token header).
13. **Callback method.** The plan lists `POST /auth/google/callback`; the BRD lists `GET`. These docs follow the BRD.
