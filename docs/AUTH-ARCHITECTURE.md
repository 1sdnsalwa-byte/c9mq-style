# Authentication, Authorization & Session Architecture

## Architectural Boundaries

1. **Identity Provider — Firebase Authentication**
   - Handles end-user federated identity (Google Sign-In via Firebase Client SDK).
   - Firebase ID tokens are **short-lived identity assertions only** and are always verified server-side using `firebase-admin` (`adminAuth.verifyIdToken(idToken, true)` with `checkRevoked = true`).
   - Firebase claims never determine company membership, RBAC roles, or operational permissions.

2. **System of Record — PostgreSQL**
   - PostgreSQL (`users`, `companies`, `drivers`, `roles`, `permissions`, `role_permissions`, `user_roles`, `accounts`, `sessions`, `auth_lockouts`, `audit_logs`) is the single source of truth for:
     - Active user status (`is_active`)
     - Company scoping (`company_id`)
     - Driver linkage (`driver_id`)
     - Enterprise RBAC role assignments (`owner`, `system_admin`, `operations_manager`, `accountant`, `fleet_manager`, `supervisor`, `driver`, `auditor`)
     - Granular permissions (`role_permissions`)
     - Credential verification (`accounts.password_hash`, per-user 16-byte random salt + `scrypt` N=16384) and login lockout tracking (`auth_lockouts`).

3. **Application Authorization — Server Session**
   - Upon successful Firebase ID token verification (`POST /api/auth/firebase`) or individual credential verification (`POST /api/auth/login`), the Express server generates a 256-bit cryptographically random session token (`crypto.randomBytes(32).toString('hex')`), stores only its **SHA-256 hash** (`sessions.token`), binds it to a strict **8-hour expiration** (`expires_at`), and sets an `HttpOnly`, `SameSite=Strict`, `Secure` (in production / HTTPS) cookie (`itejahat_session`).
   - Every protected request resolves the authenticated principal from PostgreSQL (`sessions` + `users` + `user_roles` + `role_permissions`), never trusting client-supplied `role`, `roleCode`, `companyId`, `driverId`, `userId`, `status`, or `ruleId`.

## Defense-in-Depth Controls

- **Zero Dev Presets / Shared Passwords**: All development quick-login presets and legacy shared demo hashes have been purged and explicitly blocked.
- **Brute-Force Protection**: PostgreSQL-backed rate limiting and lockout (`auth_lockouts`) triggers a 15-minute `429` lockout after 5 consecutive failed attempts within a 15-minute window, with `Retry-After` headers.
- **Session Revocation**: `POST /api/auth/logout` and administrative `POST /api/admin/users/:id/revoke-sessions` revoke active `sessions` (`revoked_at = NOW()`), immediately invalidating cookies server-side.
- **CSRF Protection**: All state-changing API routes require matching double-submit cookie (`itejahat_csrf`, `SameSite=Strict`) + `X-CSRF-Token` header (compared via `crypto.timingSafeEqual`) plus same-origin `Origin` verification.
- **Role Hierarchy & Owner Protection**:
  - `driver` queries and mutations are strictly restricted to `actor.driverId`.
  - `auditor` is read-only across all modules (zero mutation permissions).
  - `system_admin` is blocked at the domain service layer from assigning `owner`, demoting/replacing `owner`, revoking `owner` sessions, or modifying privileged `owner` / `system_admin` permissions (`403` + `authz.denied` audit entry).
- **Immutable Audit Coverage (`audit_logs`)**: Automatically logs `auth.login`, `auth.login_failed`, `auth.lockout_triggered`, `auth.logout`, `auth.session_revoked`, `rbac.role_assigned`, `rbac.permission_changed`, and `authz.denied`.
