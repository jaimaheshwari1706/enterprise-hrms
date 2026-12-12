# Phase 1A-2 — Tenant-aware authentication foundation

## Scope delivered

This package builds on the approved Phase 1A-1 Tenant and TenantMembership models and adds the tenant-aware authentication foundation to the existing HRMS.

Implemented areas:

- Global user authentication remains based on `User`.
- Organization roles and employee-profile links are resolved from `TenantMembership`.
- Access tokens carry `tid` (tenant), `mv` (membership session version), `sid` (refresh-token family), `ver` (global user token version), and an informational `role` claim.
- Refresh-token JWTs remain tenant-agnostic; the hashed refresh-token database row stores its tenant and membership version.
- Login supports one active membership, a valid `lastTenant`, or a short-lived single-use tenant-selection challenge.
- Tenant selection is stored by JTI hash and consumed atomically. Replays are rejected and audited without revoking the winning session.
- Tenant switching requires a matching access-token and refresh-cookie session family and preserves refresh-token rotation/reuse detection. It authenticates the global identity and revalidates the source membership/version in the controller, so a member can switch out of a suspended/expired source tenant without gaining access to that tenant’s business routes.
- Membership suspension/removal increments `sessionVersion` and revokes refresh tokens for that membership only.
- Tenant-wide logout increments the membership version and revokes only sessions for the active tenant. Global logout-all still revokes all sessions.
- Protected HRMS routes use the combined user-authentication and tenant-context middleware. User-global auth routes use `authenticateUser` explicitly.
- RBAC reads the verified membership role from `req.role`; it never falls back to `User.role` or the JWT role claim.
- Employee profile access in controllers uses hydrated `req.employee`. The current-user serializer receives a populated membership employee reference.
- Employee provisioning creates Employee, User, and TenantMembership together. Replica-set/sharded MongoDB uses a transaction; standalone MongoDB uses compensating cleanup for caught failures.
- Employee activation/deactivation synchronizes membership status and invalidates tenant-bound sessions. The legacy global `User.isActive` behavior remains temporarily enabled for single-tenant compatibility.
- Public self-registration is disabled by default. The server rejects enabling it in production.
- Seed scripts create/ensure the default tenant and its membership without silently reactivating suspended memberships.
- React supports the tenant-selection challenge, tenant state, session refresh, and an organization switcher.

## Important phase boundary

**This is not yet full multi-tenant data isolation.** The existing business collections and their queries are still based on the original single-organization HRMS model. In particular, the following remain Phase 1B work:

- `tenantId` on Employee, Department, Designation, Attendance, Leave, Payroll, Organization settings, and other business collections.
- Tenant-scoped reads, writes, aggregation pipelines, exports, and object-ID lookups (IDOR protection).
- Tenant-aware unique indexes and counters.
- Tenant-specific Redis keys, in-process caches, and calendar cache isolation.
- Removal of global `User.isActive` deactivation semantics.
- Safe activation/provisioning of a second tenant.

`SINGLE_TENANT_MODE` remains enabled. Do not create or activate a second tenant, and do not onboard a School or College, until Phase 1B has been completed and reviewed.

## Environment variables

Add/configure these values in the server deployment environment:

```dotenv
ALLOW_PUBLIC_REGISTRATION=false
AUTH_TENANT_SELECTION_TTL_SECONDS=300
```

`ALLOW_PUBLIC_REGISTRATION=true` is rejected at startup in production. In development, it can be enabled temporarily for legacy testing, but the intended onboarding path is invitation/provisioning.

The usual production MongoDB, JWT, CORS, SMTP and other environment settings remain required as documented in the existing deployment guide. Do not copy a developer `.env` into the deployment package.

## Migration and cutover

The package contains the approved Phase 1A-1 migration and its runbook under `server/src/migrations/README.md`.

Before any real deployment:

1. Take a verified database backup and test restore into a staging database.
2. Deploy/test this package in staging using a copy of production-like data.
3. Schedule a cutover window and pause user/employee account creation and related account changes.
4. Run the migration dry-run, resolve all blockers, execute migration, and run strict verification.
5. Strict verification must confirm there is at least one active organization administrator (`HR_ADMIN` or `SUPER_ADMIN`) with `User.isActive=true`, and no role, employee-link, status, or dangling employee mismatches.
6. Deploy backend and frontend together during the cutover. Test login, refresh, logout, logout-all, employee creation, employee deactivation/reactivation, role denial, and tenant-selection behavior with test fixtures.
7. Keep `SINGLE_TENANT_MODE` enabled. Do not create a second real tenant until Phase 1B is complete.

Do not run the migration on production solely because the package has been deployed. Follow the migration README, backup, staging, and strict-verification gates.

## Validation performed in this environment

- Backend JavaScript syntax: passed for all files under `server/src` and `server/tests`.
- Server ESLint: passed for `src` and `tests`.
- Backend unit tests: 12 suites, 159 tests passed.
- Added integration cases (not executable here because MongoDB could not be downloaded) for concurrent single-use selection, membership role overriding the legacy global role in both authorization directions, public registration denial, current-user employee hydration, tenant switching away from a suspended tenant, and idempotent membership timestamps.
- Frontend JavaScript/JSX parsing: 111 files parsed with no TypeScript transpile diagnostics.

The following checks could not be completed in this environment:

- MongoDB integration tests: `mongodb-memory-server` could not download its Linux MongoDB binary because DNS/network access to `fastdl.mongodb.org` failed (`EAI_AGAIN`). Integration tests are included in the package but are not claimed as passing here.
- Frontend production build: the installed Vite/Rolldown optional Linux native binding is unavailable in this environment. Syntax parsing passed, but a production bundle was not generated.
- The exact `mongodump`/`mongosh` backup commands in the migration README were not executed here. Test backup/restore with the actual staging/production MongoDB toolchain before cutover.

## Suggested local verification

From `server/`:

```bash
npm ci
npm run lint
npm test -- --runInBand
```

Integration tests require a working local MongoDB binary or a configured MongoDB test service. The checked-in test setup currently uses `mongodb-memory-server`.

From `client/`:

```bash
npm ci
npm run build
```

Run the frontend build with the supported Node version and platform dependencies installed.
