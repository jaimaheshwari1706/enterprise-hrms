// Phase 1A-1 migration: give the existing single-tenant HRMS a "default
// tenant" and mirror every existing login into a TenantMembership.
//
// WHAT IT WRITES: only the two NEW collections, `tenants` and
// `tenantmemberships`. It never writes to users, employees, organizations,
// attendance, leave, payroll or any other existing collection.
//
// SAFETY MODEL
//   * Dry-run is the default. Nothing is written without --execute.
//   * Idempotent: every write is an upsert keyed on (user, tenant) or on
//     isDefault:true. A membership that already exists is never modified, so
//     a rerun cannot overwrite anything that changed after a previous run.
//   * Interruption-safe: there is no multi-step state to repair. If the
//     process dies halfway, rerun the same command; it creates only what is
//     still missing.
//   * Concurrency-safe: unique indexes are built BEFORE any write, so two
//     runs racing each other cannot create duplicates.
//   * Fail-loud: if the data is in a state the script cannot safely map
//     (see "blockers") it refuses to write anything and says why.
//
// Usage (from server/):
//   npm run migrate:default-tenant            # dry-run (report only)
//   npm run migrate:default-tenant:execute    # perform the migration
//   npm run migrate:default-tenant:verify     # verification only, no writes
//   npm run migrate:default-tenant:verify-strict  # pre-cutover gate (see README)
//
// Exit codes: 0 success, 1 verification failed or unexpected error,
//             2 blocked by preflight (nothing was written).
//
// BACKUP / ROLLBACK: see README.md in this folder.
const mongoose = require('mongoose');
const { Tenant, TenantMembership, User, Organization, Employee } = require('../models');

const BATCH_SIZE = 500;
const MEMBERSHIP_SOURCE = 'MIGRATION';
const DEFAULT_TENANT_NAME = 'Default Organization';

const noop = () => {};

// --- Pure helpers (unit-tested without a database) ------------------------

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

// Legacy User.role -> TenantMembership.role. Identity for the four existing
// roles; anything else returns null so the caller can report it instead of
// guessing a role (guessing could silently grant or deny access).
function mapRole(legacyRole) {
  return TenantMembership.ROLES.includes(legacyRole) ? legacyRole : null;
}

function buildMembershipOp(user, tenantId, now = new Date()) {
  return {
    updateOne: {
      filter: { user: user._id, tenant: tenantId },
      // $setOnInsert only: an existing membership is left exactly as it is.
      update: {
        $setOnInsert: {
          user: user._id,
          tenant: tenantId,
          role: mapRole(user.role),
          employee: user.employee || null,
          status: 'ACTIVE', // account-level on/off stays User.isActive
          source: MEMBERSHIP_SOURCE,
          joinedAt: user.createdAt || now,
          createdAt: now,
          updatedAt: now,
        },
      },
      upsert: true,
      // Mongoose would otherwise add `$set: { updatedAt }`, which touches
      // memberships that already exist on a rerun. Timestamps are written
      // explicitly above, on insert only.
      timestamps: false,
    },
  };
}

// What an already-existing default tenant must look like for this migration
// to proceed. The migration is only for an existing HRMS deployment, so the
// tenant it attaches memberships to has to be an active corporate HRMS tenant.
function describeTenantProblems(tenant) {
  const problems = [];
  if (tenant.isDefault !== true) problems.push('isDefault is not true');
  if (tenant.status !== 'ACTIVE') problems.push(`status is "${tenant.status}", expected "ACTIVE"`);
  if (tenant.type !== 'CORPORATE') problems.push(`type is "${tenant.type}", expected "CORPORATE"`);
  if (!Array.isArray(tenant.products) || !tenant.products.includes('HRMS')) {
    problems.push(`products are ${JSON.stringify(tenant.products ?? null)}, expected to include "HRMS"`);
  }
  return problems;
}

// Compares a live index (as returned by collection.indexes()) with the
// specification the schema declares: name alone is not enough, because an
// index with the right name but the wrong keys or filter would silently
// weaken the uniqueness guarantees the migration relies on.
function describeIndexMismatch(spec, actual) {
  if (!actual) return ['MISSING'];
  const problems = [];
  const entries = (o) => JSON.stringify(Object.entries(o || {}));
  if (entries(actual.key) !== entries(spec.key)) {
    problems.push(`key is ${JSON.stringify(actual.key)}, expected ${JSON.stringify(spec.key)}`);
  }
  if (Boolean(actual.unique) !== spec.unique) {
    problems.push(`unique is ${Boolean(actual.unique)}, expected ${spec.unique}`);
  }
  const actualPartial = JSON.stringify(actual.partialFilterExpression ?? null);
  const expectedPartial = JSON.stringify(spec.partial ?? null);
  if (actualPartial !== expectedPartial) {
    problems.push(`partialFilterExpression is ${actualPartial}, expected ${expectedPartial}`);
  }
  return problems;
}

function defaultTenantFields(organization) {
  const rawName = (organization?.name || '').trim();
  const name = (rawName.length >= 2 ? rawName : DEFAULT_TENANT_NAME).slice(0, 120);
  return {
    name,
    slug: slugify(name) || 'default',
    type: 'CORPORATE',
    status: 'ACTIVE',
    products: ['HRMS'],
    isDefault: true,
  };
}

// --- Database helpers ------------------------------------------------------

// The default tenant is named after the HRMS organization. If there is more
// than one Organization document the script must not guess which one is the
// real one, so this refuses (preflight reports it as a blocker first; this is
// the defence in depth for anything that slips in between).
async function loadOrganizationForNaming() {
  const found = await Organization.collection.find({}, { projection: { _id: 1, name: 1, createdAt: 1 } }).sort({ createdAt: 1, _id: 1 }).limit(2).toArray();
  if (found.length > 1) {
    const err = new Error('More than one Organization document exists; refusing to choose one to name the default tenant.');
    err.code = 'MULTIPLE_ORGANIZATIONS';
    throw err;
  }
  return found[0] || null;
}

async function indexInfo(model) {
  try {
    const list = await model.collection.indexes();
    return new Map(list.map((i) => [i.name, i]));
  } catch (err) {
    // Collection does not exist yet (nothing has created it).
    if (err.code === 26 || err.codeName === 'NamespaceNotFound') return new Map();
    throw err;
  }
}

const REQUIRED_INDEXES = [
  { model: Tenant, name: 'tenant_slug_unique', key: { slug: 1 }, unique: true, partial: null },
  {
    model: Tenant,
    name: 'tenant_externalOrgId_unique',
    key: { externalOrgId: 1 },
    unique: true,
    partial: { externalOrgId: { $type: 'string' } },
  },
  { model: Tenant, name: 'tenant_single_default', key: { isDefault: 1 }, unique: true, partial: { isDefault: true } },
  { model: TenantMembership, name: 'membership_user_tenant_unique', key: { user: 1, tenant: 1 }, unique: true, partial: null },
  { model: TenantMembership, name: 'membership_tenant_role_status', key: { tenant: 1, role: 1, status: 1 }, unique: false, partial: null },
  {
    model: TenantMembership,
    name: 'membership_tenant_employee_unique',
    key: { tenant: 1, employee: 1 },
    unique: true,
    partial: { employee: { $type: 'objectId' } },
  },
];

// Conditions under which the script refuses to write anything. Each one
// would otherwise leave some user without a membership (locked out once
// authentication starts using memberships) or corrupt an unexpected state.
async function runPreflight() {
  const blockers = [];
  const warnings = [];

  const tenants = await Tenant.find().select('_id name slug status isDefault type products').lean();
  const defaults = tenants.filter((t) => t.isDefault);
  let tenantPlan;
  if (tenants.length === 0) {
    tenantPlan = 'CREATE';
  } else if (tenants.length === 1 && defaults.length === 1) {
    tenantPlan = 'EXISTS';
    const problems = describeTenantProblems(tenants[0]);
    if (problems.length > 0) {
      blockers.push({
        code: 'INVALID_EXISTING_TENANT',
        message:
          'The existing default tenant is not an active corporate HRMS tenant, so memberships must not be attached to it. ' +
          'Fix the tenant (or remove it if it was created by mistake) and run again.',
        details: [{ id: String(tenants[0]._id), slug: tenants[0].slug, problems }],
      });
    }
  } else {
    tenantPlan = 'UNEXPECTED';
    blockers.push({
      code: 'UNEXPECTED_TENANT_STATE',
      message:
        'Expected either no tenants or exactly one default tenant. Found ' +
        `${tenants.length} tenant(s), ${defaults.length} marked default. Resolve manually before migrating.`,
      details: tenants.map((t) => ({ id: String(t._id), slug: t.slug, isDefault: Boolean(t.isDefault) })),
    });
  }

  // This migration is for an existing HRMS deployment. With no users it
  // would create a tenant that nobody belongs to; first-administrator
  // provisioning is a separate, explicit flow.
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    blockers.push({
      code: 'NO_USERS_TO_MIGRATE',
      message:
        'There are no users in this database. This migration is only for an existing HRMS deployment; ' +
        'provision the first administrator separately instead.',
      details: [],
    });
  }

  // A single-tenant HRMS has exactly one Organization document. With several,
  // picking one automatically (e.g. the oldest) could name the tenant after
  // the wrong company, so an operator has to decide first.
  const organizations = await Organization.collection.find({}, { projection: { _id: 1, name: 1, createdAt: 1 } }).sort({ createdAt: 1, _id: 1 }).toArray();
  if (organizations.length > 1) {
    blockers.push({
      code: 'MULTIPLE_ORGANIZATIONS',
      message:
        `Found ${organizations.length} Organization documents; a single-tenant HRMS has exactly one. ` +
        'Remove or merge the extra ones so the correct organization is unambiguous, then run again.',
      details: organizations.map((o) => ({ id: String(o._id), name: o.name, createdAt: o.createdAt })),
    });
  }

  const roleCounts = await User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]);
  const unmappable = roleCounts.filter((r) => mapRole(r._id) === null);
  if (unmappable.length > 0) {
    blockers.push({
      code: 'UNMAPPABLE_ROLE',
      message: 'Some users have a role that does not map to a membership role; they would be left without access.',
      details: unmappable.map((r) => ({ role: r._id === undefined ? null : r._id, users: r.n })),
    });
  }

  const duplicateEmployeeLinks = await User.aggregate([
    { $match: { employee: { $type: 'objectId' } } },
    { $group: { _id: '$employee', users: { $push: '$_id' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  if (duplicateEmployeeLinks.length > 0) {
    blockers.push({
      code: 'DUPLICATE_EMPLOYEE_LINKS',
      message: 'More than one login points at the same Employee. A membership allows one login per employee per tenant.',
      details: duplicateEmployeeLinks.map((d) => ({ employee: String(d._id), users: d.users.map(String) })),
    });
  }

  return { blockers, warnings, tenantPlan, tenants };
}

async function ensureIndexes() {
  await Tenant.createIndexes();
  await TenantMembership.createIndexes();
}

async function ensureDefaultTenant() {
  const existing = await Tenant.findOne({ isDefault: true });
  if (existing) return { tenant: existing, created: false };

  const organization = await loadOrganizationForNaming();
  const fields = defaultTenantFields(organization);
  try {
    // Upsert (not create): it bypasses the single-tenant model hook, which
    // would otherwise be evaluated against a stale count if two runs race.
    // The unique partial index on isDefault arbitrates between them.
    const tenant = await Tenant.findOneAndUpdate(
      { isDefault: true },
      { $setOnInsert: fields },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return { tenant, created: true };
  } catch (err) {
    if (err.code !== 11000) throw err;
    // Lost the race to another run: use the tenant it created.
    const tenant = await Tenant.findOne({ isDefault: true });
    if (!tenant) throw err;
    return { tenant, created: false };
  }
}

// Streams users and creates the memberships that are missing. In dry-run it
// only counts. `existingUserIds` is a Set of users already having a
// membership in the default tenant (empty when the tenant does not exist).
async function syncMemberships({ tenantId, execute, existingUserIds, log }) {
  const stats = { usersTotal: 0, alreadyMember: 0, toCreate: 0, created: 0, conflicts: [] };
  let batch = [];

  const flush = async () => {
    if (batch.length === 0) return;
    const current = batch;
    batch = [];
    try {
      const result = await TenantMembership.bulkWrite(
        current.map((u) => buildMembershipOp(u, tenantId)),
        { ordered: false }
      );
      stats.created += result.upsertedCount || 0;
    } catch (err) {
      const writeErrors = err.writeErrors || err.result?.getWriteErrors?.() || [];
      if (!Array.isArray(writeErrors) || writeErrors.length === 0 || writeErrors.some((e) => (e.code ?? e.err?.code) !== 11000)) {
        throw err;
      }
      // ordered:false means every other op in the batch was still applied.
      stats.created += err.result?.upsertedCount ?? err.result?.nUpserted ?? 0;
      for (const e of writeErrors) {
        stats.conflicts.push({
          user: String(current[e.index]?._id),
          reason: 'DUPLICATE_KEY',
          message: String(e.errmsg || e.err?.errmsg || '').slice(0, 300),
        });
      }
    }
    log(`  memberships created so far: ${stats.created}`);
  };

  const cursor = User.find().select('_id role employee createdAt').lean().cursor();
  for await (const user of cursor) {
    stats.usersTotal += 1;
    if (existingUserIds.has(String(user._id))) {
      stats.alreadyMember += 1;
      continue;
    }
    stats.toCreate += 1;
    if (!execute) continue;
    batch.push(user);
    if (batch.length >= BATCH_SIZE) await flush();
  }
  if (execute) await flush();
  return stats;
}

// --- Verification ----------------------------------------------------------

// `strict` is the pre-cutover gate. These become errors instead of warnings:
//   * a membership whose role or employee link differs from the legacy User
//   * a membership that is not ACTIVE (SUSPENDED / REMOVED)
//   * a membership pointing at an Employee that no longer exists
// After cutover such states are legitimate (memberships become the source of
// truth), which is why plain verify only warns. Verification never changes
// any data.
// Checks that concern individual logins also carry the affected user ids
// (`userIds`) so an operator knows exactly whom to look at.
const SAMPLE_LIMIT = 10;
function listUsers(ids) {
  if (!ids || ids.length === 0) return '';
  const shown = ids.slice(0, SAMPLE_LIMIT).map(String).join(', ');
  return ` (users: ${shown}${ids.length > SAMPLE_LIMIT ? `, and ${ids.length - SAMPLE_LIMIT} more` : ''})`;
}

async function verifyMigration({ strict = false } = {}) {
  const checks = [];
  const add = (name, severity, ok, detail, userIds) => {
    const check = { name, severity, ok: Boolean(ok), detail };
    if (userIds && userIds.length > 0) check.userIds = userIds.map(String);
    checks.push(check);
  };

  const tenants = await Tenant.find().lean();
  const defaultTenant = tenants.find((t) => t.isDefault);
  add('exactly one tenant exists', 'error', tenants.length === 1, `tenants found: ${tenants.length}`);
  add('that tenant is the default tenant', 'error', Boolean(defaultTenant), defaultTenant ? `slug: ${defaultTenant.slug}` : 'no default tenant');
  add('default tenant is ACTIVE', 'error', defaultTenant?.status === 'ACTIVE', `status: ${defaultTenant?.status ?? 'n/a'}`);
  add('default tenant type is CORPORATE', 'error', defaultTenant?.type === 'CORPORATE', `type: ${defaultTenant?.type ?? 'n/a'}`);
  add(
    'default tenant has the HRMS product',
    'error',
    Array.isArray(defaultTenant?.products) && defaultTenant.products.includes('HRMS'),
    `products: ${JSON.stringify(defaultTenant?.products ?? null)}`
  );

  for (const spec of REQUIRED_INDEXES) {
    const info = await indexInfo(spec.model);
    const problems = describeIndexMismatch(spec, info.get(spec.name));
    add(`index ${spec.model.collection.name}.${spec.name}`, 'error', problems.length === 0, problems.length === 0 ? 'present, matches specification' : problems.join('; '));
  }

  if (!defaultTenant) return summarize(checks);
  const tenantId = defaultTenant._id;

  const userCount = await User.countDocuments();
  const memberCount = await TenantMembership.countDocuments({ tenant: tenantId });
  add('membership count equals user count', 'error', userCount === memberCount, `users: ${userCount}, memberships: ${memberCount}`);

  const isMissing = { $eq: [{ $type: '$m' }, 'missing'] };
  const isMismatched = {
    $and: [
      { $ne: [{ $type: '$m' }, 'missing'] },
      {
        $or: [
          { $ne: ['$m.role', '$role'] },
          { $ne: [{ $ifNull: ['$m.employee', null] }, { $ifNull: ['$employee', null] }] },
        ],
      },
    ],
  };
  const [mirror] = await User.aggregate([
    {
      $lookup: {
        from: TenantMembership.collection.name,
        let: { uid: '$_id' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$user', '$$uid'] }, { $eq: ['$tenant', tenantId] }] } } }],
        as: 'm',
      },
    },
    { $project: { role: 1, employee: 1, m: { $arrayElemAt: ['$m', 0] } } },
    {
      $group: {
        _id: null,
        withoutMembership: { $sum: { $cond: [isMissing, 1, 0] } },
        mismatched: { $sum: { $cond: [isMismatched, 1, 0] } },
        missingIds: { $push: { $cond: [isMissing, '$_id', '$$REMOVE'] } },
        mismatchedIds: { $push: { $cond: [isMismatched, '$_id', '$$REMOVE'] } },
      },
    },
  ]);
  add(
    'every user has a membership in the default tenant',
    'error',
    (mirror?.withoutMembership ?? 0) === 0,
    `users without membership: ${mirror?.withoutMembership ?? 0}${listUsers(mirror?.missingIds)}`,
    mirror?.missingIds
  );
  // Plain verify: a warning, because after cutover roles legitimately change
  // through memberships. Strict (pre-cutover gate): an error.
  add(
    'memberships mirror the legacy User role/employee',
    strict ? 'error' : 'warn',
    (mirror?.mismatched ?? 0) === 0,
    `differing: ${mirror?.mismatched ?? 0}${listUsers(mirror?.mismatchedIds)}`,
    mirror?.mismatchedIds
  );

  // Right after migration every membership is ACTIVE. A suspended or removed
  // membership before cutover means someone changed state outside the
  // migration, and the user would be locked out (or wrongly kept out) as soon
  // as authentication starts reading memberships.
  const nonActive = await TenantMembership.aggregate([
    { $match: { tenant: tenantId, status: { $ne: 'ACTIVE' } } },
    { $group: { _id: '$status', users: { $push: '$user' } } },
    { $sort: { _id: 1 } },
  ]);
  const nonActiveIds = nonActive.flatMap((g) => g.users);
  add(
    'every membership is ACTIVE',
    strict ? 'error' : 'warn',
    nonActiveIds.length === 0,
    nonActiveIds.length === 0
      ? 'all memberships are ACTIVE'
      : `non-ACTIVE memberships — ${nonActive.map((g) => `${g._id}: ${g.users.length}`).join(', ')}${listUsers(nonActiveIds)}`,
    nonActiveIds
  );

  const [orphans] = await TenantMembership.aggregate([
    { $match: { tenant: tenantId } },
    { $lookup: { from: User.collection.name, localField: 'user', foreignField: '_id', as: 'u' } },
    { $match: { u: { $size: 0 } } },
    { $count: 'n' },
  ]);
  add('no membership points at a missing user', 'error', (orphans?.n ?? 0) === 0, `orphans: ${orphans?.n ?? 0}`);

  const [dangling] = await TenantMembership.aggregate([
    { $match: { tenant: tenantId, employee: { $type: 'objectId' } } },
    { $lookup: { from: Employee.collection.name, localField: 'employee', foreignField: '_id', as: 'e' } },
    { $match: { e: { $size: 0 } } },
    { $group: { _id: null, users: { $push: '$user' } } },
  ]);
  const danglingIds = dangling?.users ?? [];
  add(
    'no membership points at a missing employee',
    strict ? 'error' : 'warn',
    danglingIds.length === 0,
    `dangling employee links: ${danglingIds.length}${listUsers(danglingIds)}`,
    danglingIds
  );

  // At least one enabled organization administrator must remain able to
  // enter the HRMS after tenant-aware authentication is enabled. HR_ADMIN is
  // sufficient because every existing administrator route accepts it too.
  const adminMemberships = await TenantMembership.find({
    tenant: tenantId,
    role: { $in: ['HR_ADMIN', 'SUPER_ADMIN'] },
    status: 'ACTIVE',
  }).select('user role').lean();
  const adminUserIds = adminMemberships.map((item) => item.user);
  const enabledAdminUsers = adminUserIds.length
    ? await User.find({ _id: { $in: adminUserIds }, isActive: true }).select('_id').lean()
    : [];
  const enabledAdminIds = new Set(enabledAdminUsers.map((item) => String(item._id)));
  const activeAdminCount = enabledAdminIds.size;
  const adminSeverity = strict ? 'error' : 'warn';
  add(
    'at least one active organization administrator',
    adminSeverity,
    activeAdminCount > 0,
    `active HR_ADMIN/SUPER_ADMIN users: ${activeAdminCount}${listUsers(enabledAdminUsers.map((item) => item._id))}`,
    enabledAdminUsers.map((item) => item._id)
  );

  const enabledSuperAdminCount = adminMemberships.filter(
    (item) => item.role === 'SUPER_ADMIN' && enabledAdminIds.has(String(item.user))
  ).length;
  add(
    'at least one active SUPER_ADMIN membership',
    'warn',
    enabledSuperAdminCount > 0,
    `active SUPER_ADMIN users: ${enabledSuperAdminCount}`
  );

  return summarize(checks);
}

function summarize(checks) {
  return { passed: checks.every((c) => c.ok || c.severity !== 'error'), checks };
}

// --- Orchestration ---------------------------------------------------------

async function runMigration({ execute = false, log = noop } = {}) {
  const mode = execute ? 'EXECUTE' : 'DRY-RUN';
  log(`Mode: ${mode}`);

  const preflight = await runPreflight();
  const report = {
    mode,
    status: 'OK',
    blockers: preflight.blockers,
    warnings: preflight.warnings,
    tenant: null,
    memberships: null,
    verification: null,
  };

  if (preflight.blockers.length > 0) {
    report.status = 'BLOCKED';
    return report;
  }

  let tenantId = null;
  if (preflight.tenantPlan === 'EXISTS') {
    const existing = preflight.tenants[0];
    tenantId = existing._id;
    report.tenant = { action: 'EXISTS', id: String(existing._id), slug: existing.slug };
  } else {
    const organization = await loadOrganizationForNaming();
    const planned = defaultTenantFields(organization);
    report.tenant = { action: execute ? 'CREATE' : 'WOULD_CREATE', name: planned.name, slug: planned.slug };
  }

  if (execute) {
    log('Building indexes (before any write)...');
    await ensureIndexes();
    const { tenant, created } = await ensureDefaultTenant();
    tenantId = tenant._id;
    report.tenant = { action: created ? 'CREATED' : 'EXISTS', id: String(tenant._id), slug: tenant.slug };
  }

  let existingUserIds = new Set();
  if (tenantId) {
    const rows = await TenantMembership.find({ tenant: tenantId }).select('user').lean();
    existingUserIds = new Set(rows.map((r) => String(r.user)));
  }

  log('Syncing memberships...');
  const stats = await syncMemberships({ tenantId, execute, existingUserIds, log });
  report.memberships = stats;

  if (execute) {
    report.verification = await verifyMigration();
    if (!report.verification.passed || stats.conflicts.length > 0) report.status = 'FAILED';
  }
  return report;
}

// --- CLI -------------------------------------------------------------------

function printReport(report, print) {
  print('');
  print(`=== Default tenant migration: ${report.mode} → ${report.status} ===`);
  for (const w of report.warnings || []) print(`WARNING [${w.code}] ${w.message}`);
  for (const b of report.blockers || []) {
    print(`BLOCKER [${b.code}] ${b.message}`);
    print(`        ${JSON.stringify(b.details)}`);
  }
  if (report.tenant) print(`Tenant:      ${JSON.stringify(report.tenant)}`);
  if (report.memberships) {
    const m = report.memberships;
    const verb = report.mode === 'EXECUTE' ? `created ${m.created}` : `would create ${m.toCreate}`;
    print(`Memberships: ${m.usersTotal} user(s), ${m.alreadyMember} already member, ${verb}, ${m.conflicts.length} conflict(s)`);
    for (const c of m.conflicts) print(`  conflict user=${c.user}: ${c.message}`);
  }
  if (report.verification) printVerification(report.verification, print);
  if (report.mode === 'DRY-RUN' && report.status === 'OK') print('\nNo changes were made. Re-run with --execute to apply.');
}

function printVerification(verification, print) {
  print(`Verification: ${verification.passed ? 'PASSED' : 'FAILED'}`);
  for (const c of verification.checks) {
    const mark = c.ok ? 'ok  ' : c.severity === 'error' ? 'FAIL' : 'warn';
    print(`  [${mark}] ${c.name} — ${c.detail}`);
  }
}

async function main(argv) {
  const args = new Set(argv);
  const env = require('../config/env');

  if (args.has('--help')) {
    console.log('Usage: node src/migrations/migrateDefaultTenant.js [--execute | --verify-only | --verify-strict]');
    return 0;
  }

  // Mongoose would otherwise create the (empty) collections and build the
  // schema indexes the moment it connects — a write, even in dry-run. This
  // script builds indexes itself, and only under --execute.
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
  console.log(`Connected to database "${mongoose.connection.name}"`);
  try {
    if (args.has('--verify-only') || args.has('--verify-strict')) {
      const verification = await verifyMigration({ strict: args.has('--verify-strict') });
      printVerification(verification, console.log);
      return verification.passed ? 0 : 1;
    }
    const report = await runMigration({ execute: args.has('--execute'), log: console.log });
    printReport(report, console.log);
    if (report.status === 'BLOCKED') return 2;
    return report.status === 'OK' ? 0 : 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error('[migrate:default-tenant] failed:', err);
      process.exit(1);
    });
}

module.exports = {
  runMigration,
  verifyMigration,
  runPreflight,
  slugify,
  mapRole,
  buildMembershipOp,
  defaultTenantFields,
  describeTenantProblems,
  describeIndexMismatch,
  loadOrganizationForNaming,
  REQUIRED_INDEXES,
};
