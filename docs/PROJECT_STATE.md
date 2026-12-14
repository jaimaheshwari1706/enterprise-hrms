# Project State

**Updated:** December 14, 2026

## Current Stage

Step 1 — Hygiene and verified baseline. Phase A is not complete. Phase A/A1 security work and Phase A2.1 bulk-seed role separation are prepared together for a reviewed checkpoint. No commit or push has been made for these changes. Step 2A has not started.

## Git State

- Branch: `chore/monorepo-restructure-20261212-1214`
- HEAD: `77d1b8e7100c1fbfc1dc4d266c14eb9bcd1ae183`
- Upstream: `origin/chore/monorepo-restructure-20261212-1214` (aligned with HEAD before checkpoint staging).
- Recovery branch: `backup/pre-restructure-20261212-121428` at `ce7e26d`.
- Preserved tag: `pre-restructure` at `ce7e26d`.
- Recovery tag: `pre-restructure-backup-20261212-121428` at `ce7e26d`.
- No tracked or untracked files from the earlier Phase A/A1 work were discarded. The existing work remains in the working tree and is unstaged until the reviewed checkpoint is prepared.

## Original Baseline

See `docs/BASELINE.md`; preserve its historical results.

- Backend baseline: 19 suites passed, 19 failed; 284 tests passed, 13 failed. One known blocker is `googleAuth is not defined`; tenant and education failures are also recorded.
- Frontend lint and build failed at `client/src/pages/auth/LoginPage.jsx:699`; frontend tests passed (7 files, 55 tests).
- Recorded dependency vulnerabilities: server 39 (29 moderate, 6 high, 4 critical); client 10 (3 moderate, 7 high).

## Phase A/A1 Security Work

- Removed fixed credentials from admin scripts and removed the published demo credential from the current README. Historical exposure remains under investigation; do not treat that credential as valid.
- Added shared seed safety checks. Production is denied, persistent database access remains disabled, and no script falls back to `MONGO_URI`.
- Disposable operations use a script-owned `MongoMemoryServer`; data is discarded when the process exits.
- Corrected hidden terminal credential input and terminal cleanup behavior. Runtime credentials require at least 16 characters and are obtained through the approved parent-process secret input or hidden prompt; `.env` values are not consumed.
- The reset CLI refuses persistent operation. Reset logic does not reactivate disabled accounts. Future persistent reset procedures require session revocation through `sessionService.revokeAllSessions(user, { reason: 'password' })`.
- Focused security verification: `seedCredentialSecurity.test.js` — 1 suite, 27 tests passed.

## Phase A2.1 Bulk Seed

- Bulk demo seed now creates 18 users: 5 `MANAGER` and 13 `EMPLOYEE`; it creates no `SUPER_ADMIN` or `HR_ADMIN` users or memberships.
- Each disposable account gets a cryptographically generated, unique in-memory credential and its own password hash. Raw credentials are not logged or persisted. Disposable accounts do not persist between seed executions.
- All five departments have manager heads; employee reports and leave approvals use manager profiles. Pending requests remain pending. Salary, attendance, payroll, notification, and membership references were verified on an owned in-memory database.
- Focused tests passed: `seedDemoAccounts.test.js` — 2 tests; employee/payroll validation — 10 tests; payroll calculations — 28 tests.
- Employee and leave integration suites remain blocked before test execution by the existing `googleAuth is not defined` import error. They are not reported as passing.

## Outstanding Work and Risks

- An authorized operator must investigate whether the historical credential was used. Account impact remains unknown; follow `docs/SECURITY_ACCOUNT_ROTATION_CHECKLIST.md`. No account rotation or production access has occurred.
- Persistent development bootstrap remains unavailable; demo seed data is disposable.
- README's demo-account table still lists the former `SUPER_ADMIN` and `HR_ADMIN` bulk-seed accounts. Updating that setup documentation is deferred to Phase A4; do not rely on those entries as accounts created by the current bulk seed.
- Earlier backend/frontend baseline failures and dependency vulnerabilities remain; see `docs/BASELINE.md`.
- Phase A2.2: separate privileged account bootstrap and demo credential work. Phase A3: dynamic E2E credentials. Phase A4: documentation completion.
- Final Phase A review and checkpoint approval remain outstanding. Do not describe Phase A as complete.
- Phases B–E and monorepo restructuring have not started.

## Decisions and Constraints

- Keep `SINGLE_TENANT_MODE` enabled until Phase 1B isolation is tested and reviewed.
- Organization-level `SUPER_ADMIN` is distinct from `PLATFORM_ADMIN`.
- Work one step at a time, plan before implementation, use small reviewable batches, preserve behavior, and never expose or commit secrets.

## Current Roadmap

1. Phase A1 — Database safety: implemented; reviewed for commit preparation.
2. Phase A2.1 — Bulk seed role separation: implemented; independently reviewed as safe to commit.
3. Phase A2.2 — Separate privileged account bootstrap and remaining demo credential work.
4. Phase A3 — Dynamic E2E credentials.
5. Phase A4 — Documentation completion.
6. Final Phase A review and approved checkpoint commit.
7. Phase B–E security remediation.
8. Step 2A — Monorepo folder movement.

**Exact next action:** Review the staged Phase A/A1 and A2.1 checkpoint. Do not commit or push until approved. Do not start A2.2, A3, A4, Phases B–E, or Step 2A.
