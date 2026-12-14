# Enterprise HRMS

A portfolio-grade Enterprise HR Management System (MERN) with server-enforced RBAC and a documented production-grade concurrency bug fix.

[![CI](https://github.com/jaimaheshwari1706/enterprise-hrms/actions/workflows/ci.yml/badge.svg)](https://github.com/jaimaheshwari1706/enterprise-hrms/actions/workflows/ci.yml)
![License: Unlicensed](https://img.shields.io/badge/license-unlicensed-lightgrey)

## Overview

A full employee-lifecycle HR platform — think a simplified Zoho People / Keka
— covering authentication & RBAC, org structure, employee records,
attendance, leave with approvals, payroll, role-specific dashboards,
notifications, audit logs, global search, and Excel export. Built as a
structured, interview-defensible full-stack project: every module is
intentionally kept simple and explainable rather than maximally "enterprise."

## Problem

Most portfolio HR systems stop at CRUD. This one adds two things a real
engineering interview would actually probe: RBAC enforced **server-side**
down to query-level scoping (a manager can't see another team's data by
editing the URL), and a documented, root-caused production-grade concurrency
bug — not a hypothetical one, a real bug this project shipped and then fixed
(see BUG-001 below).

## Architecture

```mermaid
flowchart LR
  Browser["React 19 SPA<br/>(Redux Toolkit)"] -->|REST + Bearer JWT| API["Express API<br/>(RBAC middleware)"]
  API --> Mongo[("MongoDB<br/>(Mongoose)")]
  API -->|cache-aside, optional| Redis[("Redis")]
  API -->|uploads, optional| Cloudinary["Cloudinary"]
  API -->|optional| SMTP["SMTP<br/>(Nodemailer)"]
  Browser -.httpOnly refresh cookie.-> API
```

**Scope decisions worth knowing:**
- **`User` vs. `Employee` are separate models.** `User` is the login identity
  (email/password/role); `Employee` is the HR profile (department, salary,
  etc). This lets `SUPER_ADMIN` exist without an HR record and mirrors how
  most real HRMS platforms split auth from HR data.
- **Attendance and Leave share data.** Approved leave writes `Attendance`
  records with `status: 'Leave'` — no separate "who's on leave today"
  bookkeeping needed.
- **Redis and Cloudinary are both optional in development.** The app runs
  correctly with either disabled — Redis falls back to a no-op cache client,
  uploads fail with a clear `503` rather than crashing.

### RBAC matrix

| Action | SUPER_ADMIN | HR_ADMIN | MANAGER | EMPLOYEE |
|---|:---:|:---:|:---:|:---:|
| Manage Organization | ✅ | ✅ | ❌ | ❌ |
| Departments/Designations CRUD | ✅ | ✅ | view | view |
| Employees CRUD | ✅ | ✅ | view team | view self |
| Attendance check-in/out | ✅ | ✅ | ✅ | ✅ |
| View all attendance | ✅ | ✅ | team only | self only |
| Apply leave | ✅ | ✅ | ✅ | ✅ |
| Approve/reject leave | ✅ | ✅ (fallback) | direct reports | ❌ |
| Configure salary / generate payroll | ✅ | ✅ | ❌ | ❌ |
| View own payroll | ✅ | ✅ | ✅ | ✅ |
| Audit logs / Excel export | ✅ | ✅ | ❌ | ❌ |

## Engineering Decisions

- **One generic `Approval` model, not a leave-specific one.** Only
  `LeaveRequest` uses it today (`requestType: 'LEAVE'`), but the shape
  (`requestType` + `requestId`) means a future request type could reuse it
  without a new workflow engine.
- **Manager scoping is enforced server-side**, not just hidden in the UI.
  Every team-scoped endpoint validates that an explicit `employee` filter is
  actually within the manager's team before applying it.
- **Refresh-token rotation is atomic and hashed.** Access tokens are
  short-lived (15m) and held only in memory (Redux); the refresh token
  (7d) is rotated on every use, stored **hashed** (SHA-256, never raw) so a
  single session can be revoked without invalidating every other session,
  and delivered as an httpOnly cookie the frontend JS never touches. This
  decision is what BUG-001 (below) exposed and then hardened.
- **Passwords are hashed with bcrypt** (10 salt rounds); never logged or
  returned by any API (`select: false` on the schema field). Every
  sensitive endpoint's role check is verified directly in
  `RBAC_TEST_REPORT.md`, independent of what the frontend happens to show.

### Case study: BUG-001 — the session that logged itself out

**Symptom:** Login works and the dashboard loads, but a browser refresh
sometimes logs the user back out even though the refresh-token cookie is
still valid.

**Root cause, three layers deep:**
1. `client/src/App.jsx` dispatched `bootstrapAuth()` on mount with no guard
   against duplicate invocation — React `<StrictMode>` double-invokes
   effects in development, firing **two concurrent**
   `POST /auth/refresh-token` requests on the same cookie.
2. The backend's rotation logic did a non-atomic read-then-write
   (`findOne()` → mutate → `.save()`), so both concurrent requests could
   read the token as "not yet revoked" before either write landed.
3. Refresh tokens had no per-token nonce; JWT `iat` only has
   second-granularity, so two tokens minted in the same second were
   byte-identical, throwing a duplicate-key error on the unique
   `tokenHash` index.

Whichever racing request lost got rejected, and because Redux applies
reducers in promise-settlement order (not dispatch order), the rejection
sometimes overwrote a perfectly valid `authenticated` state.

**Fix:** an RTK `condition` guard on `bootstrapAuth` (no second concurrent
network call), a random `jti` nonce on every minted refresh token, and an
atomic `findOneAndUpdate({ tokenHash, user, revokedAt: null, expiresAt: { $gt: now } }, { revokedAt: now })`
in place of `findOne` + `save()`.

**Verified:** reproduced directly via two concurrent curl requests on one
fresh cookie (one `409`, one `401`, pre-fix); re-ran after the fix (one
clean `200` with rotated cookie, one clean `401` — no crash, no lost
session). Full writeup in `BUGS.md`.

## Trade-offs

- **Rate limiter is per-process unless Redis is enabled.** With
  `REDIS_ENABLED=false` (the default) `express-rate-limit` counts in memory —
  correct for a single instance, but N instances behind a load balancer each
  give a client N × the limit. With Redis enabled the counters move to a
  shared store (`server/src/middleware/rateLimiter.js`, no extra dependency)
  and fail *open* if Redis is unreachable so a cache blip never takes the API
  down; the Mongo-backed per-account lockout still applies either way.
- **Notifications are polled (30s), not pushed via WebSockets.** Simpler to
  build and reason about; the trade-off is up to 30s of staleness, which is
  fine at this scale but wouldn't hold up as a real-time collaboration
  requirement.
- **E2E migration is pending Phase A3.** The current `e2e/smoke.mjs` still
  depends on the former bulk-seed behavior and privileged demo accounts. It
  has not been migrated or verified against the disposable per-account seed;
  do not treat its former role coverage or check counts as current results.
- **Single-tenant by design** — one `Organization` document per deployment,
  not a multi-tenant SaaS. Simpler data model, at the cost of not being
  resellable as-is.
- **Payroll policy is a setting, not an assumption.** Pro-rating (none /
  calendar days / working days) and unpaid-leave deduction are explicit
  organization settings that default to the historical fixed-monthly
  behaviour; the engine (`server/src/utils/payrollCalculations.js`) is pure
  and unit-tested for every branch, and each payslip stores the day
  snapshot it was computed from.

## Testing

```bash
cd server && npm run lint && npm test        # ESLint + Jest (unit + integration)
cd client && npm run lint && npm test && npm run build   # oxlint + Vitest + build
```

**Backend baseline (December 12, 2026):** the recorded `npm test` run failed: 19 suites passed, 19 failed; 284 tests passed, 13 failed. Reported failures include `googleAuth is not defined` and tenant/education failures. See [`docs/BASELINE.md`](docs/BASELINE.md).

**Focused Phase A verification:** 67 tests passed across credential security, demo seed, employee/payroll validation, and payroll calculation suites. Employee and leave integration suites are blocked at import by `googleAuth is not defined`; they did not run.

**Frontend baseline - 55 Vitest + Testing Library tests across 7 files:** `DataTable` (sorting, states, pagination, mobile cards), `Modal` (focus trap, Escape, focus return), `EmployeePicker`, `useApiQuery` (cancellation, stale-response guard), the auth slice + axios interceptors (login, session restore, silent refresh, expiry) and the leave form / approvals flows. The recorded frontend lint and build checks failed; see [`docs/BASELINE.md`](docs/BASELINE.md).

**E2E migration is pending Phase A3.** The current smoke workflow still invokes the bulk seed and expects former privileged demo accounts. It is not verified against the current implementation; no current E2E check count or four-role coverage is claimed.

This project has also been through a full manual QA pass (auth lifecycle,
RBAC, every CRUD module, uploads, pagination/search/filters, dashboards,
exports), producing **4 in-repo QA artifacts**: [`BUGS.md`](BUGS.md) (5 real
bugs found and fixed, root-caused),
[`TEST_REPORT.md`](TEST_REPORT.md), [`API_TEST_REPORT.md`](API_TEST_REPORT.md)
(61 endpoints inventoried), and [`RBAC_TEST_REPORT.md`](RBAC_TEST_REPORT.md).

## Screenshots

**Login**
![Login](docs/screenshots/login.png)

**HR Dashboard**
![HR Dashboard](docs/screenshots/hr-dashboard.png)

**Employees**
![Employees list](docs/screenshots/employees-list.png)

**Leave Approvals**
![Leave approvals](docs/screenshots/leave-approvals.png)

**Payroll Management**
![Payroll management](docs/screenshots/payroll-management.png)

## Getting Started

**Prerequisites:** Node.js 20+ (built/tested on Node 22), MongoDB (local
`mongod` or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster).
Optional: Redis, Cloudinary account, SMTP credentials.

Quickest path from a fresh clone (root `package.json` just wraps the two
independent projects below — `client/` and `server/` still have their own
lockfiles and can be run standalone exactly as before):

```bash
npm run install:all   # installs server/ and client/ separately
cp server/.env.example server/.env   # edit MONGO_URI etc.
cp client/.env.example client/.env
```

The running API uses `MONGO_URI` from its server runtime configuration.
Starting the app does not populate demo users. Start the API and frontend
separately:

```bash
cd server && npm run dev   # API: http://localhost:5000
cd client && npm run dev   # Vite: http://localhost:5173 (in another terminal)
```

### Backend

```bash
cd server
cp .env.example .env
npm install
npm run dev                  # http://localhost:5000/api/health
```

The API connects to the database configured by `MONGO_URI`. Persistent demo
account provisioning is currently unavailable; `npm run seed` does not fill
this configured database.

### Frontend

```bash
cd client
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

### Environment variables

**`server/.env`** — see [`server/.env.example`](server/.env.example) for the
application runtime variables (`MONGO_URI`, `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`,
`APP_TIMEZONE`, `AUTH_MAX_FAILED_LOGINS`/`AUTH_LOCKOUT_MINUTES`,
`AUTH_REFRESH_REUSE_GRACE_SECONDS`, `LOG_LEVEL`,
`REDIS_ENABLED`/`REDIS_URL`, `CLOUDINARY_*`, `EMAIL_ENABLED`/`SMTP_*`,
`CLIENT_URL`, `CORS_ORIGINS`, `NODE_ENV`). In production the server refuses to
boot without `MONGO_URI` and two distinct JWT secrets of at least 32
characters. Seed and account-management scripts do not provision persistent
accounts; see the disposable demo fixture notes below.

`APP_TIMEZONE` (IANA name, default `Asia/Kolkata`) decides which calendar day
a check-in or leave day belongs to — attendance keys are stored as UTC
midnight of that business day so the server's own timezone (Render = UTC)
never matters.

**`client/.env`** — `VITE_API_BASE_URL` (baked in at build time; see Docker
note below), optional `VITE_CURRENCY` (default `INR`) and `VITE_LOCALE`
(default `en-IN`) for money formatting.

### Demo data & accounts

```bash
cd server
NODE_ENV=development npm run seed
```

⚠️ **Disposable demo fixtures.** The bulk seed creates one organization with 18 accounts across 5 departments: 5 `MANAGER` and 13 `EMPLOYEE`. It runs only in a script-owned `MongoMemoryServer`; all seeded accounts and data disappear when the seed process ends and its in-memory server stops. It never populates the application's configured `MONGO_URI`.

The seed generates a unique random credential for each account, hashes each credential separately, and never prints or saves the raw values. Credentials are discarded with the in-memory database, so this is fixture generation and does not provide reusable demo logins. No default credentials are provided.

The bulk seed does not create `SUPER_ADMIN` or `HR_ADMIN`. Persistent administrator provisioning is currently disabled. The separate `npm run seed:admin` script can create a `SUPER_ADMIN` only in its script-owned disposable database; that account disappears when the database stops. A separate `HR_ADMIN` bootstrap has not been implemented. The standalone `reset-admin-password.cjs` CLI refuses operation, and persistent password resets are unavailable through it. No default administrator credentials exist.

### Docker

```bash
docker compose up --build
```

Runs MongoDB, Redis, the API, and the nginx-served frontend together
(`docker-compose.yml`, root). Override secrets via a root `.env` file or
inline env vars. The client's `VITE_API_BASE_URL` is baked in at build
time — rebuild with `--build-arg VITE_API_BASE_URL=...` if the API isn't at
`localhost:5000`.

## Deployment (Vercel + Render + MongoDB Atlas)

```
GitHub → Vercel (Root Directory: client/)  → static Vite build, SPA rewrite
GitHub → Render (Root Directory: server/)  → Express, long-running Node process
                                            → MongoDB Atlas / Redis / Cloudinary / SMTP
```

The backend stays a normal Express server (`app.listen`, persistent Mongo
connection, cookie-based sessions) — it is **not** converted to Vercel
serverless functions, since that would require rewriting the auth/cookie
model and connection handling for a stateless-per-invocation runtime. Render
(or Railway) runs it as-is, using the same `server/Dockerfile` this repo
already ships for Docker Compose.

### 1. MongoDB Atlas

Create a free cluster → Database Access (add a user) → Network Access
(allow Render's outbound IPs, or `0.0.0.0/0` if you're fine trusting
username/password alone) → copy the connection string into `MONGO_URI`.

### 2. Backend → Render

Either use the included `render.yaml` (New → Blueprint, point at this repo)
or configure manually: New → Web Service → Root Directory `server` → Build
Command `npm ci` → Start Command `npm start` → Health Check Path `/api/ready`.
Set every env var from `server/.env.example` in the Render dashboard —
**`NODE_ENV=production`** matters beyond logging: it's what makes the
refresh-token cookie use `secure`/`sameSite: 'none'` correctly (see
`server/src/utils/cookies.js`) and what enables `trust proxy` for Render's
reverse proxy. Leave `REDIS_ENABLED`/`EMAIL_ENABLED` at `false` if you don't
need caching or real emails yet — both degrade gracefully.

### 3. Frontend → Vercel

Import the repo → Project Settings → **Root Directory: `client`** (this is
the step that fixes a bare "404: NOT_FOUND" on the whole site — without it,
Vercel has no root `package.json` to build from). Framework preset should
auto-detect as Vite. Set the environment variable:

```
VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api
```

`client/vercel.json` already ships an SPA rewrite
(`{"source":"/(.*)","destination":"/index.html"}`) so refreshing on
`/dashboard`, `/employees`, `/attendance`, etc. serves `index.html` and lets
React Router take over, instead of 404ing.

### 4. Connect the two

Set `CORS_ORIGINS` on Render to your Vercel origin(s), comma-separated. Vercel
gives every deployment its own hostname (`<project>-<hash>-<team>.vercel.app`),
so list the stable production domain plus a `*` entry for previews, e.g.
`https://hrms.vercel.app,https://hrms-*-your-team.vercel.app` — the `*`
matches one hostname label, never a dot. Values are trimmed, trailing slashes
ignored, case-insensitive. Redeploy the backend after changing it — it's read
once at process start. A preflight from an unlisted origin now answers
`403 CORS_ORIGIN_DENIED` (not a 404), so a wrong value is obvious in the
Network tab. `VITE_API_BASE_URL` on Vercel must include the `/api` prefix.

### 5. Optional integrations

- **Redis** — Render Key Value, or Upstash's free tier → `REDIS_URL`,
  `REDIS_ENABLED=true`. Enables response caching *and* shared rate-limit
  counters; required as soon as the API runs on more than one instance.
- **Cloudinary** — free account → `CLOUDINARY_CLOUD_NAME`/`API_KEY`/
  `API_SECRET`.
- **SMTP** — a Gmail App Password or any transactional-email provider →
  `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS`, `EMAIL_ENABLED=true`.

### Troubleshooting

| Symptom | Likely cause |
|---|---|
| `404: NOT_FOUND` on every route on Vercel | Root Directory isn't set to `client` — Vercel has nothing to build at the repo root. |
| `404` only on deep routes (`/dashboard`) but `/` works | `client/vercel.json`'s SPA rewrite is missing or wasn't deployed — every non-root path needs to fall back to `index.html`. |
| Login/refresh always `401` in production, credentials are correct | `CORS_ORIGINS` on Render doesn't contain the Vercel origin (a preflight then returns `403 CORS_ORIGIN_DENIED`), or `NODE_ENV` isn't `production` on Render — check both before assuming a code bug. |
| CORS error in the browser console | Same as above — the request origin must be an exact string match in `CORS_ORIGINS`. |
| Login works but a page refresh always logs you out | This was BUG-001 (see above) — already fixed; if it recurs, check the refresh-token cookie is actually being set (`Set-Cookie` in the login response) and that `secure`/`sameSite` match your protocol. |
| `500`/crash on `/api/auth/login` specifically on Render | `trust proxy` not applied — `express-rate-limit@7` throws on Render's `X-Forwarded-For` header without it (already fixed in `server/src/config/env.js`/`app.js`; relevant if you fork and remove that line). |

### Before deploying this anywhere real (checklist)

1. **Rotate both JWT secrets** — the placeholders in this public repo can
   forge a token for any user, including `SUPER_ADMIN`, if left in place.
   Production now refuses to boot without them set (`config/env.js`).
2. **Serve over HTTPS** — in production the refresh-token cookie requires
   `secure: true`, so plain HTTP silently breaks session persistence. Both
   Vercel and Render provide this by default.
3. **Set `CORS_ORIGINS` to the exact production origin(s)** — no wildcard,
   ever, alongside `credentials: true`.
4. **Never expose MongoDB/Redis directly** — the shipped compose file maps
   both ports straight to the host with no auth; fine on a laptop, not on a
   public VM. Atlas/Render-hosted Redis handle this for you.
5. **Never seed production:** bulk seeding is disposable-only and runs in its script-owned `MongoMemoryServer`; it does not populate the application database. Do not use seed or bootstrap scripts to seed production. Persistent provisioning requires a separately provisioned and reviewed development trust mechanism. Historical credential exposure still requires an authorized impact assessment; see [`docs/SECURITY_ACCOUNT_ROTATION_CHECKLIST.md`](docs/SECURITY_ACCOUNT_ROTATION_CHECKLIST.md).

6. **Set `APP_TIMEZONE`** to the organization's timezone so "today" for
   attendance and leave is computed correctly regardless of where the
   server runs.

## Project Structure

```
enterprise-hrms/
├── client/                    React + Vite frontend (own package.json/lockfile)
│   └── src/{api,app,components,features,layouts,pages,routes}/
│   └── vercel.json             SPA rewrite for React Router on Vercel
├── server/                    Express backend (own package.json/lockfile)
│   └── src/{config,controllers,middleware,models,routes,services,seed,utils,validations}/
│   └── tests/{unit,integration}/
├── package.json                root convenience scripts only — not a workspace
├── render.yaml                  Render Blueprint for the backend
├── docker-compose.yml
├── BUGS.md, *_TEST_REPORT.md      internal QA records (see Testing above)
├── DEPLOYMENT_AUDIT.md, SECURITY_REPORT.md, PRODUCTION_DEPLOYMENT_REPORT.md
└── README.md
```

## Future Improvements / Roadmap

- Move the rate limiter's store to Redis (`rate-limit-redis`) before running
  more than one server instance.
- Route-level code-splitting (`React.lazy`) to bring the ~934KB bundle down.
- Centralized error tracking (Sentry or similar) — currently only
  `morgan('combined')` access logs to stdout.
- Automated MongoDB backups for any real deployment.
- Dependency advisories currently open, tracked rather than force-upgraded
  (breaking changes, not exploitable in this app's current usage):
  `bcrypt`'s `node-pre-gyp`→`tar` chain (critical, fix requires `bcrypt@6`),
  `exceljs`→`uuid` (moderate), and `react-router`
  ([GHSA-qwww-vcr4-c8h2](https://github.com/advisories/GHSA-qwww-vcr4-c8h2),
  high, scoped to RSC mode which this app doesn't use).

## License

Not yet licensed — no `LICENSE` file exists in this repository, so all
rights are reserved by default (both `package.json` files reflect this as
`"license": "UNLICENSED"`).

## Learn More

- [GitHub](https://github.com/jaimaheshwari1706)
