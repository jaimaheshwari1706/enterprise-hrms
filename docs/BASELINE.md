# Pre-restructure engineering baseline

**Recorded:** December 12, 2026
**Purpose:** Capture observed installation, test, lint, build, and Git results before restructuring. Compare future verification results with this baseline; do not describe existing failures as newly introduced without a comparison.

## Environment

- Node.js: `v22.23.2`
- npm: `10.9.8`
- Branch: `chore/monorepo-restructure-20261212-1214`
- HEAD: `3c02df5517bfcb0ade69d189e6a673728cde932e`
- Updated `main` / `origin/main`: `3c02df5517bfcb0ade69d189e6a673728cde932e`
- No application changes were pending at baseline capture.

## Installation

- `npm run install:all` — **Passed** (exit code 0).
- Server dependency audit summary: **39 vulnerabilities** — 29 moderate, 6 high, 4 critical.
- Client dependency audit summary: **10 vulnerabilities** — 3 moderate, 7 high.
- These counts are the output reported during installation; no `npm audit fix` was run.

## Backend

- `cd server && npm test` — **Failed**.
- Test suites: **19 passed, 19 failed**.
- Tests: **284 passed, 13 failed**.
- Reported failures include `googleAuth is not defined` and tenant/education test failures. This document records the observed categories; it does not claim these are the only failure causes.

## Frontend

- `cd client && npm run lint` — **Failed**.
- Syntax error at `client/src/pages/auth/LoginPage.jsx:699`.
- Lint also reported undefined `HROneLogo` and additional warnings.
- `cd client && npm test -- --run` — **Passed**: 7 test files, 55 tests.
- `cd client && npm run build` — **Failed** due to the `LoginPage.jsx:699` syntax error.

## Development command

- Root `npm run dev` — **Blocked**: the command did not start because `concurrently` was unavailable at the repository root. The root install wrapper installs server and client dependencies, not the root development dependency.

## Git checks

- `git diff --check` — **Passed**.
- Working branch: `chore/monorepo-restructure-20261212-1214`.
- HEAD and updated `main`: `3c02df5517bfcb0ade69d189e6a673728cde932e`.
- Working tree: clean; no application changes pending.

## Interpretation

Installation and frontend unit tests succeeded. Backend tests, frontend lint, and frontend build failed on the recorded baseline. The root development command was blocked by a missing root dependency. Preserve these distinctions when reporting later checks; do not claim an overall passing baseline.
