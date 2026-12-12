# Project state

**Updated:** December 12, 2026

## Current stage

Step 1 — Hygiene and baseline. Step 1.3 documentation is prepared in this change. Step 2A has not started.

## Git state

- Branch: `chore/monorepo-restructure-20261212-1214`
- Starting HEAD: `3c02df5517bfcb0ade69d189e6a673728cde932e`
- Updated `main` / `origin/main`: `3c02df5517bfcb0ade69d189e6a673728cde932e`
- Recovery branch: `backup/pre-restructure-20261212-121428` at `ce7e26d`.
- Preserved tag: `pre-restructure` at `ce7e26d`.
- Recovery tag: `pre-restructure-backup-20261212-121428` at `ce7e26d`.
- Before this documentation change, the worktree was clean and no application changes were pending.

## Verified baseline

See `docs/BASELINE.md` for commands, environment versions, counts, and distinctions between pass, failure, and blocked checks.

- Install passed; npm reported 39 server vulnerabilities (29 moderate, 6 high, 4 critical) and 10 client vulnerabilities (3 moderate, 7 high).
- Backend tests failed: 19 suites passed, 19 failed; 284 tests passed, 13 failed. Reported failures include undefined `googleAuth` and tenant/education failures.
- Frontend lint failed at `client/src/pages/auth/LoginPage.jsx:699`; undefined `HROneLogo` and additional warnings were also reported.
- Frontend tests passed: 7 files, 55 tests.
- Frontend build failed due to the `LoginPage.jsx:699` syntax error.
- Root development command was blocked because root `concurrently` was unavailable.
- `git diff --check` passed.

## Decisions and constraints

- Preserve the existing application behavior; do not fix application bugs as part of documentation or folder restructuring.
- Keep `SINGLE_TENANT_MODE` enabled until Phase 1B data isolation is tested and reviewed.
- Organization-level `SUPER_ADMIN` is not `PLATFORM_ADMIN`.
- Work one roadmap step at a time, plan before code changes, and keep implementation batches to approximately five files.
- Never expose or commit secrets. Compare future verification against `docs/BASELINE.md`.
- No dependencies, lockfiles, application logic, or folder layout are to be changed in this documentation step.

## Roadmap

1. Step 1 — Hygiene and baseline (current).
2. Step 2A — Move folders.
3. Step 2B — Enable npm workspaces.
4. Step 3 — Backend modularization.
5. Later — Separate HRMS, Education, and SuperAdmin frontends.

## Outstanding issues

- Existing backend test failures include undefined `googleAuth` and tenant/education failures.
- Frontend lint and build fail on the syntax error at `client/src/pages/auth/LoginPage.jsx:699`; lint also reports undefined `HROneLogo` and other warnings.
- Dependency vulnerability counts are recorded in `docs/BASELINE.md` and have not been remediated here.
- Root `npm run dev` requires `concurrently` at the root to start.

## Exact next action

Review `docs/BASELINE.md` and decide the disposition of the existing backend/frontend failures and dependency vulnerabilities as Step 1 work. Do not start Step 2A until Step 1 is reviewed and accepted; keep Step 2B and Step 3 out of scope as well.
