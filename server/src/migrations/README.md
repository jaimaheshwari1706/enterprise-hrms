# Migration: default tenant (Phase 1A-1)

Gives the existing single-tenant HRMS a **default tenant** and mirrors every
existing login into a `TenantMembership`.

**It writes only to two new collections: `tenants` and `tenantmemberships`.**
It never writes to `users`, `employees`, `organizations`, `attendances`,
leave, payroll or any other existing collection, and nothing in the running
app reads the new collections yet (that starts in Phase 1A-2).

It is for an **existing HRMS deployment only**: it refuses to run on a
database with no users (`NO_USERS_TO_MIGRATE`). Provisioning the first
administrator of a brand-new deployment is a separate flow.

## Deployment and migration are two separate operations

The application connects with `autoIndex: false` and `autoCreate: false`.
Registering the models does not create collections or indexes at application
startup. The migration command explicitly creates the required collections
and indexes. Its dry-run connects with the same automatic creation disabled
and writes nothing.

## Safe cutover procedure (read this before production)

**Do not run the production migration weeks before Phase 1A-2.** The
migration is a snapshot: it copies each user's role and employee link at the
moment it runs, and it never updates a membership that already exists. Any
user created afterwards by the old flow has no membership, and once
authentication starts requiring memberships (Phase 1A-2) that user cannot
log in.

The only runtime code paths that create a `User` are:

- `POST /api/employees` (`employee.controller.js`, `createEmployee`)
- `POST /api/auth/register` (`auth.controller.js`, `register`)
- the seed scripts (`npm run seed`, `npm run seed:admin`)

No endpoint changes `User.role` or `User.employee` after creation (updates
touch only the email and `isActive`, neither of which is mirrored), but a
manual edit in the database would.

Run the migration in the final cutover window, together with the 1A-2
deployment:

1. **Announce a short maintenance window.**
2. **Pause user creation and role/profile changes:** no `POST /api/employees`,
   no `POST /api/auth/register`, no seed scripts, no manual edits to
   `users.role` or `users.employee`. (Block the routes at the proxy, or put
   the API in maintenance mode, or simply schedule the window outside
   working hours and tell HR.)
3. **Back up** (see below).
4. **Dry-run**, read the output, resolve any blockers.
5. **Execute** the migration.
6. **Strict verification** must pass:
   `npm run migrate:default-tenant:verify-strict`
7. **Only then** deploy/enable tenant-aware authentication (Phase 1A-2).
8. Lift the maintenance window.

If strict verification fails, do not enable tenant-aware authentication.
Fix the cause (the output names example user ids), then verify again. The
migration never repairs or overwrites an existing membership by itself.

## Commands

All commands run from `server/` with `MONGO_URI` pointing at the target
database.

| Command | What it does |
| --- | --- |
| `npm run migrate:default-tenant` | Dry-run (default). Writes nothing. |
| `npm run migrate:default-tenant:execute` | Performs the migration, then verifies. |
| `npm run migrate:default-tenant:verify` | Read-only verification. |
| `npm run migrate:default-tenant:verify-strict` | Read-only **pre-cutover gate** (see below). |

Exit codes: `0` success, `1` verification failed or unexpected error,
`2` blocked by preflight (nothing was written).

### Backup

Belt and braces: the migration only adds collections, but back up before
touching production.

```bash
mongodump --uri="$MONGO_URI" --gzip --archive="hrms-before-default-tenant-$(date +%F).gz"
```

On Atlas, a fresh on-demand snapshot is the better option; confirm it shows
as completed first. Rehearse the whole procedure on a copy (staging, or the
backup restored into a scratch database) before production.

## Preflight blockers

If any blocker is present the script refuses to create indexes, the tenant
or any membership (exit code 2). Dry-run reports them too.

| Blocker | Meaning | Fix |
| --- | --- | --- |
| `NO_USERS_TO_MIGRATE` | The `users` collection is empty | Not an existing HRMS deployment; provision the first admin separately |
| `UNEXPECTED_TENANT_STATE` | Tenants exist but not exactly one, or the only one is not the default | Inspect `tenants`; remove stray test tenants or mark the right one `isDefault: true` |
| `INVALID_EXISTING_TENANT` | The one existing default tenant is not `ACTIVE`, not type `CORPORATE`, or does not include the `HRMS` product | Correct the tenant, or remove it if it was created by mistake. The message lists every problem |
| `MULTIPLE_ORGANIZATIONS` | More than one `Organization` document exists. The script never picks one (for example the oldest) on its own, because it could name the tenant after the wrong company. The blocker lists each organization's id, name and `createdAt` | Remove or merge the extras so exactly one remains |
| `UNMAPPABLE_ROLE` | A user has a role outside the four HRMS roles | Correct that user's `role` |
| `DUPLICATE_EMPLOYEE_LINKS` | Two logins point at one Employee | Clear `employee` on the extra login |

With exactly one `Organization` document the tenant is named after it; with
none it is called "Default Organization".

## Verification

`verify` (also run automatically after `--execute`) checks, without writing:

- exactly one tenant, it is the default, `ACTIVE`, type `CORPORATE`, with the
  `HRMS` product;
- all six indexes exist and match their specification **exactly**: name,
  key pattern (including order), `unique`, and `partialFilterExpression`;
- membership count equals user count, every user has a membership, and no
  membership points at a missing user;
- **warnings** (they do not fail plain verification):
  - a membership differs from its legacy `User` role/employee link;
  - a membership is not `ACTIVE` (`SUSPENDED` or `REMOVED`);
  - a membership points at an `Employee` that no longer exists;
  - there is no active `SUPER_ADMIN` membership.
  - there is no active organization administrator (an `ACTIVE` `HR_ADMIN` or `SUPER_ADMIN` membership whose `User.isActive` is `true`).

`verify-strict` is the same, except that membership drift checks and the enabled-organization-administrator check become **errors**:

| Condition | Plain verify | Strict verify |
| --- | --- | --- |
| Membership role or employee link differs from the legacy `User` | warning | **error** |
| Membership status is `SUSPENDED` or `REMOVED` (`ACTIVE` passes) | warning | **error** |
| Membership points at a missing `Employee` | warning | **error** |
| No enabled `HR_ADMIN` or `SUPER_ADMIN` remains | warning | **error** |

Every check that concerns individual logins names the affected user ids in
its output (the first ten in the text, with "and N more"; the full list is
in the check's `userIds` when `verifyMigration()` is called from code).

Use `verify-strict` as the gate in the cutover procedure. After cutover such
differences are legitimate (roles and statuses will be managed through
memberships), so use plain `verify` from then on. Verification never
repairs or overwrites anything.

## If the run is interrupted

Run the same command again. Every write is an upsert keyed on
`(user, tenant)` or `isDefault: true`, an existing membership is never
modified, and there is no state to repair. The rerun creates only what is
still missing. Unique indexes are built before any write, so two runs
racing each other cannot create duplicates.

## Rollback

Because only the two new collections are written, rolling back means
removing them. Existing data needs no restore.

**While nothing reads memberships (until Phase 1A-2 is deployed):**

```js
// mongosh
db.tenantmemberships.drop();
db.tenants.drop();
```

The application does not recreate these collections automatically because
`autoCreate` and `autoIndex` are disabled. Rerun the reviewed migration to
recreate them if rollback is followed by another cutover attempt.

**After a later phase starts using memberships:** deploy the previous app
version first, then remove only what the migration created:

```js
// mongosh
db.tenantmemberships.deleteMany({ source: "MIGRATION" });
// only if no memberships remain for the tenant:
db.tenants.deleteOne({ isDefault: true });
```

Restoring the `mongodump` archive is only needed after a disaster, not for a
normal rollback.

## Single-tenant lock

`models/Tenant.js` refuses to create a second tenant (`SINGLE_TENANT_MODE`).
The platform must stay single-tenant until Phase 1B (tenant-scoped queries,
caches, indexes) is complete. The lock is a code constant so lifting it is a
reviewed change, not a config toggle.


# Phase 1B: tenant data backfill and index migration

Phase 1B is separate from the Phase 1A-1 membership migration above. It assigns
`tenantId` to every HRMS business document, converts legacy string `_id`
counters to tenant-keyed counter documents, replaces global unique indexes with
tenant-aware compound unique indexes, and verifies the result. The app remains
in `SINGLE_TENANT_MODE`; this migration does not authorize creating a second
tenant.

## Preflight and execution

From `server/`, point `MONGO_URI` at a staging copy and run:

```bash
npm run migrate:tenant-data                  # dry-run only
npm run migrate:tenant-data:execute          # writes tenantId and builds indexes
npm run migrate:tenant-data:verify-strict    # required release gate
```

The first command is read-only. Execution refuses multiple tenants, an invalid
default tenant, more than one Organization settings record, foreign tenant IDs,
unique-index conflicts and unexpected counter formats. It backfills business
data, converts legacy counter documents, builds every tenant-aware business
index, explicitly creates/verifies indexes for global system models
(`User`, `RefreshToken`, `Tenant`, `TenantMembership`, `TenantSelection`, and
`TenantLock`), and only then drops known legacy global unique indexes.

The application has `autoIndex: false` and `autoCreate: false`; indexes are not
silently created or changed at server boot. The migration is therefore also the
index deployment mechanism for both tenant-scoped and global/system models.
The production startup gate refuses to accept traffic until strict verification
passes.

Take a complete MongoDB backup before execution. The migration is designed to
be rerunnable, but rollback after counter conversion or index replacement
should restore the complete pre-migration backup rather than attempt ad-hoc
field removal. Rehearse both migration and restore on staging.

Authentication/security `AuditLog` rows written before a tenant is selected
remain intentionally unscoped. The migration does not assign these historical
global events to the default tenant. Tenant audit queries cannot return them.
Business audit events written inside an organization request inherit the active
tenant context. Historical audit rows with no tenant remain global rather than
being guessed into an organization; they are not returned by tenant audit
queries.

## Release gate

Do not create or activate another tenant yet. Keep the `Tenant.js`
`SINGLE_TENANT_MODE` guard enabled. Before a later multi-tenant release, run the
full cross-tenant isolation, IDOR, population, aggregation, cache and index test
matrices and complete OrgBuilder provisioning controls.
