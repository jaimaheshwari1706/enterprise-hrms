# Engineering guidance

## Current repository conventions

- The repository currently contains independent `client/` and `server/` npm projects with separate lockfiles. Do not assume npm workspaces are enabled.
- The client is a React application built with Vite and ES modules.
- The server is an Express/Mongoose application using CommonJS.
- Follow the conventions and scripts in the package belonging to the code being changed.

## Target architecture

- Backend target: `apps/api/src/{core,modules/hrms,modules/education,modules/platform}`.
- Frontend targets: `apps/hrms-web`, `apps/education-web`, and `apps/superadmin-web`.
- Shared packages: `ui`, `api-client`, `auth-client`, and `config`.
- These paths describe the approved target. Do not move folders or implement the target until the corresponding roadmap step is authorized.

## Product and security decisions

- Keep `SINGLE_TENANT_MODE` enabled until Phase 1B data isolation has been tested and reviewed.
- An organization-level `SUPER_ADMIN` is distinct from `PLATFORM_ADMIN`; never treat one role as the other.
- Never expose, log, or commit secrets, credentials, private keys, or real environment files. Keep `.env` files out of Git; use example files with placeholders for documented configuration.
- Restructuring must preserve existing behavior. Do not introduce business-logic or API behavior changes as part of folder moves or workspace setup.

## Change workflow

- Work on one roadmap step at a time. Do not begin a later step until the current step is reviewed.
- Plan before code changes. State the scope, affected boundaries, and verification plan before implementation.
- Keep each implementation batch to approximately five files maximum. Split larger work into reviewable batches.
- Preserve existing user changes. Inspect Git status and diffs before editing, staging, or committing.
- Do not modify dependencies or lockfiles as a side effect of unrelated work. Change them only when the active step requires it and the change is explicitly planned.
- Avoid unrelated cleanup, generated files, build output, dependency directories, and local data in commits.

## Verification and baseline

- Read `docs/BASELINE.md` before making or evaluating changes.
- Compare test, lint, build, installation, and development-command results with that recorded baseline. Distinguish pre-existing failures from regressions and report blocked commands separately from failures.
- Do not claim a check passed unless its command completed successfully.
- Do not change application logic solely to make the restructuring baseline appear green. Report existing failures and handle remediation as a separately planned task.

## Roadmap boundaries

1. Step 1 — Hygiene and verified test baseline.
2. Step 2A — Move folders according to the approved target architecture above.
3. Step 2B — Enable npm workspaces.
4. Step 3 — Modularize the backend into `core/` and `modules/`.
5. Later — Separate HRMS, Education, and SuperAdmin frontend applications.

Do not start Step 2A, Step 2B, or Step 3 while completing Step 1.
