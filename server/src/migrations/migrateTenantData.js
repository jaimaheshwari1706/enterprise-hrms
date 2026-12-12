#!/usr/bin/env node
require('dotenv').config();
const mongoose = require('mongoose');
const env = require('../config/env');
const {
  Tenant,
  TenantMembership,
  TenantLock,
  TenantSelection,
  User,
  RefreshToken,
  Employee,
  Department,
  Designation,
  Attendance,
  LeaveType,
  LeaveRequest,
  Approval,
  Salary,
  Payroll,
  Notification,
  AuditLog,
  Organization,
  Counter,
  ProductEntitlement,
  ServiceRequestNonce,
  ProvisioningLock,
  Campus, AcademicYear, Student, Faculty, SchoolClass, Section,
  EducationDepartment, Program, Subject, Enrollment,
  FacultyAssignment, EducationAttendanceSession, EducationAttendanceRecord, StudentQrCredential,
  EducationTimetableEntry, AttendanceCorrectionRequest, GuardianStudentLink,
  EducationFeeInvoice, EducationFeePayment, EducationExam, EducationExamResult,
  EducationTransportRoute, EducationTransportAssignment, EducationLibraryBook, EducationLibraryLoan, EducationHostelRoom, EducationHostelAllocation,
  EducationPaymentOrder, EducationGradeScale, EducationReportCard,
  NotificationPreference, EducationReminderRun,
} = require('../models');

const MODELS = [
  Employee, Department, Designation, Attendance, LeaveType, LeaveRequest,
  Approval, Salary, Payroll, Notification, AuditLog, Organization, Counter,
  Campus, AcademicYear, Student, Faculty, SchoolClass, Section,
  EducationDepartment, Program, Subject, Enrollment,
  FacultyAssignment, EducationAttendanceSession, EducationAttendanceRecord, StudentQrCredential,
  EducationTimetableEntry, AttendanceCorrectionRequest, GuardianStudentLink,
  EducationFeeInvoice, EducationFeePayment, EducationExam, EducationExamResult,
  EducationTransportRoute, EducationTransportAssignment, EducationLibraryBook, EducationLibraryLoan, EducationHostelRoom, EducationHostelAllocation,
  EducationPaymentOrder, EducationGradeScale, EducationReportCard,
  NotificationPreference, EducationReminderRun,
];

// autoIndex/autoCreate are disabled in the application. These global/system
// collections therefore need an explicit index pass too; otherwise refresh
// token TTL/reuse lookups and tenant-selection single-use guarantees could
// silently lose their supporting indexes in a fresh or restored database.
const SYSTEM_MODELS = [User, RefreshToken, Tenant, TenantMembership, TenantSelection, TenantLock, ProductEntitlement, ServiceRequestNonce, ProvisioningLock];
const LEGACY_GLOBAL_UNIQUE_INDEX_NAMES = {
  employees: ['employeeId_1', 'email_1'],
  departments: ['code_1'],
  designations: ['code_1'],
  attendances: ['employee_1_date_1'],
  leavetypes: ['name_1'],
  payrolls: ['employee_1_month_1', 'payslipNumber_1'],
  salaries: ['employee_1'],
};

function parseMode(argv) {
  const flags = new Set(argv);
  const modes = ['--execute', '--verify-only', '--verify-strict'].filter((flag) => flags.has(flag));
  if (modes.length > 1 || argv.some((flag) => !['--execute', '--verify-only', '--verify-strict', '--dry-run'].includes(flag))) {
    throw new Error('Use one of: --dry-run (default), --execute, --verify-only, --verify-strict');
  }
  if (flags.has('--verify-only')) return 'verify';
  if (flags.has('--verify-strict')) return 'strict';
  if (flags.has('--execute')) return 'execute';
  return 'dry-run';
}

function sameId(a, b) {
  return String(a) === String(b);
}

function indexName(keys, options = {}) {
  if (options.name) return options.name;
  return Object.entries(keys).map(([key, direction]) => `${key}_${direction}`).join('_');
}

async function collectionExists(name) {
  const collections = await mongoose.connection.db.listCollections({ name }, { nameOnly: true }).toArray();
  return collections.length > 0;
}

async function ensureCollections() {
  for (const Model of MODELS) {
    const name = Model.collection.collectionName;
    if (!(await collectionExists(name))) {
      try {
        await mongoose.connection.db.createCollection(name);
      } catch (err) {
        if (err.codeName !== 'NamespaceExists' && err.code !== 48) throw err;
      }
    }
  }
}

async function loadDefaultTenant() {
  const tenants = await Tenant.find({}).select('_id name slug type status products isDefault').lean();
  const valid = tenants.filter((tenant) => (
    tenant.isDefault === true
    && tenant.status === 'ACTIVE'
    && tenant.type === 'CORPORATE'
    && Array.isArray(tenant.products)
    && tenant.products.includes('HRMS')
  ));
  return { tenants, tenant: valid.length === 1 ? valid[0] : null };
}

async function duplicateGroups(Model, keys, partial = {}) {
  if (!(await collectionExists(Model.collection.collectionName))) return [];
  const match = { ...partial };
  delete match.tenantId;
  const groupId = {};
  for (const field of Object.keys(keys)) {
    if (field !== 'tenantId') groupId[field] = `$${field}`;
  }
  if (!Object.keys(groupId).length) return [];
  const rows = await Model.collection.aggregate([
    { $match: match },
    { $group: { _id: groupId, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 5 },
  ]).toArray();
  return rows;
}

async function runPreflight() {
  const blockers = [];
  const warnings = [];
  const { tenants, tenant } = await loadDefaultTenant();
  if (tenants.length !== 1) {
    blockers.push({ code: 'SINGLE_TENANT_REQUIRED', message: `Expected exactly one tenant before Phase 1B data migration; found ${tenants.length}.` });
  }
  if (!tenant) {
    blockers.push({ code: 'DEFAULT_TENANT_NOT_READY', message: 'One ACTIVE CORPORATE default tenant with HRMS entitlement is required.' });
  }

  if (await Organization.collection.countDocuments({}) > 1) {
    blockers.push({ code: 'MULTIPLE_ORGANIZATIONS', message: 'More than one Organization settings document exists. Resolve it manually before tenant migration.' });
  }

  if (tenant) {
    for (const Model of MODELS) {
      const collection = Model.collection;
      const count = await collection.countDocuments({ tenantId: { $exists: true, $nin: [null, tenant._id] } });
      if (count > 0) {
        blockers.push({ code: 'FOREIGN_TENANT_DATA', collection: collection.collectionName, count, message: `${count} documents already belong to another tenant.` });
      }
      for (const [keys, options] of Model.schema.indexes()) {
        if (Model === Counter || !options.unique) continue;
        const duplicates = await duplicateGroups(Model, keys, options.partialFilterExpression || {});
        if (duplicates.length) {
          blockers.push({
            code: 'UNIQUE_INDEX_CONFLICT',
            collection: collection.collectionName,
            index: indexName(keys, options),
            examples: duplicates,
            message: `Duplicate values prevent building ${indexName(keys, options)}.`,
          });
        }
      }
    }
    for (const Model of SYSTEM_MODELS) {
      for (const [keys, options] of Model.schema.indexes()) {
        if (!options.unique) continue;
        const duplicates = await duplicateGroups(Model, keys, options.partialFilterExpression || {});
        if (duplicates.length) {
          blockers.push({
            code: 'SYSTEM_UNIQUE_INDEX_CONFLICT',
            collection: Model.collection.collectionName,
            index: indexName(keys, options),
            examples: duplicates,
            message: `Duplicate values prevent building system index ${indexName(keys, options)}.`,
          });
        }
      }
    }

    const oldCounters = await Counter.collection.find({ key: { $exists: false } }).limit(1000).toArray();
    if (oldCounters.some((counter) => typeof counter._id !== 'string' || !Number.isFinite(Number(counter.seq || 0)) || Number(counter.seq || 0) < 0)) {
      blockers.push({ code: 'UNKNOWN_COUNTER_FORMAT', message: 'A legacy counter has no key and does not use the expected string _id / non-negative numeric sequence format.' });
    }
    const keyedCounters = await Counter.collection.find({ key: { $type: 'string' } }, { projection: { _id: 1, key: 1, tenantId: 1, seq: 1 } }).toArray();
    const counterGroups = new Map();
    for (const counter of keyedCounters) {
      if (!(counter._id instanceof mongoose.Types.ObjectId)) {
        blockers.push({ code: 'UNKNOWN_COUNTER_FORMAT', message: `Counter ${String(counter._id)} has a key but does not use an ObjectId _id.` });
      }
      if (!Number.isFinite(Number(counter.seq || 0)) || Number(counter.seq || 0) < 0) {
        blockers.push({ code: 'UNKNOWN_COUNTER_FORMAT', message: `Counter ${String(counter._id)} has an invalid sequence value.` });
      }
      const group = counterGroups.get(counter.key) || [];
      group.push(String(counter._id));
      counterGroups.set(counter.key, group);
    }
    for (const [key, ids] of counterGroups.entries()) {
      if (ids.length > 1) blockers.push({ code: 'COUNTER_KEY_CONFLICT', key, ids, message: `Multiple counter documents use key ${key}; resolve them before migration.` });
    }
  }

  return { tenant, blockers, warnings };
}

async function migrateCounterDocuments(tenantId) {
  const collection = Counter.collection;
  const legacy = await collection.find({ key: { $exists: false } }).toArray();
  let converted = 0;
  for (const document of legacy) {
    if (typeof document._id !== 'string') continue;
    const key = document._id;
    // A previous interrupted/partially rolled deployment may already have a
    // new-format counter with the same key but a null/missing tenantId. Merge
    // into that row instead of creating a second key and failing the unique
    // tenant+key index later. Foreign-tenant rows are blocked in preflight.
    const candidates = await collection.find({
      key,
      $or: [{ tenantId }, { tenantId: null }, { tenantId: { $exists: false } }],
    }).toArray();
    const keeper = candidates.find((row) => sameId(row.tenantId, tenantId)) || candidates[0] || null;
    const seq = Math.max(Number(document.seq || 0), ...candidates.map((row) => Number(row.seq || 0)));
    const now = new Date();

    if (keeper) {
      await collection.updateOne(
        { _id: keeper._id },
        { $set: { tenantId, key, seq, updatedAt: now } }
      );
      const duplicateIds = candidates.filter((row) => !sameId(row._id, keeper._id)).map((row) => row._id);
      if (duplicateIds.length) await collection.deleteMany({ _id: { $in: duplicateIds } });
    } else {
      await collection.insertOne({
        tenantId,
        key,
        seq,
        createdAt: document.createdAt || now,
        updatedAt: now,
      });
    }
    await collection.deleteOne({ _id: document._id });
    converted += 1;
  }
  await collection.updateMany(
    { key: { $exists: true }, $or: [{ tenantId: { $exists: false } }, { tenantId: null }] },
    { $set: { tenantId, updatedAt: new Date() } }
  );
  return converted;
}

async function backfillTenantId(tenantId) {
  const results = [];
  for (const Model of MODELS) {
    if (Model === Counter) continue;
    const collection = Model.collection;
    const missingFilter = { $or: [{ tenantId: { $exists: false } }, { tenantId: null }] };
    const before = await collection.countDocuments(missingFilter);

    // Login/security events written before a user selects an organization are
    // intentionally global. Assigning all historical AuditLog rows to the
    // default tenant would expose pre-tenant authentication events in that
    // tenant's audit feed. Business audit events written inside a request
    // already have tenantId via AsyncLocalStorage and are left untouched.
    if (Model === AuditLog) {
      results.push({
        collection: collection.collectionName,
        before,
        modified: 0,
        intentionallyUnscoped: true,
      });
      continue;
    }

    const result = await collection.updateMany(missingFilter, { $set: { tenantId } });
    results.push({ collection: collection.collectionName, before, modified: result.modifiedCount || 0 });
  }
  const convertedCounters = await migrateCounterDocuments(tenantId);
  results.push({ collection: Counter.collection.collectionName, countersConverted: convertedCounters });
  return results;
}

async function dropLegacyGlobalUniqueIndexes() {
  const dropped = [];
  for (const [collectionName, names] of Object.entries(LEGACY_GLOBAL_UNIQUE_INDEX_NAMES)) {
    const Model = MODELS.find((item) => item.collection.collectionName === collectionName);
    if (!Model || !(await collectionExists(collectionName))) continue;
    const indexes = await Model.collection.indexes();
    for (const name of names) {
      const index = indexes.find((item) => item.name === name && item.unique === true);
      if (!index) continue;
      await Model.collection.dropIndex(name);
      dropped.push(`${collectionName}.${name}`);
    }
  }
  return dropped;
}

async function createTenantIndexes() {
  const created = [];
  for (const Model of MODELS) {
    const indexes = Model.schema.indexes();
    for (const [keys, options] of indexes) {
      const name = indexName(keys, options);
      await Model.collection.createIndex(keys, { ...options, name });
      created.push(`${Model.collection.collectionName}.${name}`);
    }
  }
  return created;
}

async function createSystemIndexes() {
  const created = [];
  for (const Model of SYSTEM_MODELS) {
    for (const [keys, options] of Model.schema.indexes()) {
      const name = indexName(keys, options);
      await Model.collection.createIndex(keys, { ...options, name });
      created.push(`${Model.collection.collectionName}.${name}`);
    }
  }
  return created;
}

function indexMatches(actual, keys, options = {}) {
  if (!actual) return false;
  const expectedTtl = options.expireAfterSeconds;
  const actualTtl = actual.expireAfterSeconds;
  return JSON.stringify(actual.key) === JSON.stringify(keys)
    && Boolean(actual.unique) === Boolean(options.unique)
    && Boolean(actual.sparse) === Boolean(options.sparse)
    && JSON.stringify(actual.partialFilterExpression || null) === JSON.stringify(options.partialFilterExpression || null)
    && (expectedTtl === undefined
      ? actualTtl === undefined
      : Number(actualTtl) === Number(expectedTtl));
}

async function verifyModelIndexes(Model, strict, errors, warnings) {
  const collection = Model.collection;
  const actualIndexes = await collection.indexes().catch(() => []);
  const missingIndexes = [];
  for (const [keys, options] of Model.schema.indexes()) {
    const expectedName = indexName(keys, options);
    const actual = actualIndexes.find((item) => item.name === expectedName);
    if (!indexMatches(actual, keys, options)) missingIndexes.push(expectedName);
  }
  if (missingIndexes.length) (strict ? errors : warnings).push({
    code: 'MISSING_OR_DRIFTED_SYSTEM_INDEXES',
    collection: collection.collectionName,
    indexes: missingIndexes,
  });
  return { collection: collection.collectionName, indexesVerified: missingIndexes.length === 0 };
}

async function verifyTenantData({ strict = false } = {}) {
  const { tenant } = await loadDefaultTenant();
  const errors = [];
  const warnings = [];
  if (!tenant) errors.push({ code: 'DEFAULT_TENANT_NOT_READY', message: 'Valid default tenant not found.' });

  if (tenant) {
    const allTenants = await Tenant.countDocuments({});
    if (allTenants !== 1) errors.push({ code: 'SINGLE_TENANT_REQUIRED', count: allTenants, message: `Expected exactly one tenant before multi-tenant data isolation is activated; found ${allTenants}.` });
  }

  const systemCollections = [];
  for (const Model of SYSTEM_MODELS) {
    systemCollections.push(await verifyModelIndexes(Model, strict, errors, warnings));
  }

  const collections = [];
  if (tenant) {
    for (const Model of MODELS) {
      const collection = Model.collection;
      const missing = await collection.countDocuments({ $or: [{ tenantId: { $exists: false } }, { tenantId: null }] });
      const foreign = await collection.countDocuments({ tenantId: { $exists: true, $nin: [null, tenant._id] } });
      // AuditLog deliberately permits tenant-less authentication/security
      // events (e.g. failed login before a tenant is selected). Such rows are
      // not visible to tenant-scoped audit queries and are not a cutover error.
      if (missing && Model !== AuditLog) (strict ? errors : warnings).push({ code: 'MISSING_TENANT_ID', collection: collection.collectionName, count: missing });
      if (foreign) errors.push({ code: 'FOREIGN_TENANT_DATA', collection: collection.collectionName, count: foreign });

      const actualIndexes = await collection.indexes().catch(() => []);
      const missingIndexes = [];
      const legacyNames = LEGACY_GLOBAL_UNIQUE_INDEX_NAMES[collection.collectionName] || [];
      const legacyRemaining = actualIndexes.filter((item) => legacyNames.includes(item.name) && item.unique === true).map((item) => item.name);
      if (legacyRemaining.length) errors.push({ code: 'LEGACY_GLOBAL_UNIQUE_INDEX_REMAINS', collection: collection.collectionName, indexes: legacyRemaining });
      for (const [keys, options] of Model.schema.indexes()) {
        const expectedName = indexName(keys, options);
        const actual = actualIndexes.find((item) => item.name === expectedName);
        if (!indexMatches(actual, keys, options)) missingIndexes.push(expectedName);
      }
      if (missingIndexes.length) (strict ? errors : warnings).push({ code: 'MISSING_OR_DRIFTED_INDEXES', collection: collection.collectionName, indexes: missingIndexes });
      collections.push({ collection: collection.collectionName, missingTenantId: Model === AuditLog ? 0 : missing, unscopedAuditEvents: Model === AuditLog ? missing : 0, foreignTenantId: foreign, indexesVerified: missingIndexes.length === 0 && legacyRemaining.length === 0 });
    }
  }

  const oldCounters = (await collectionExists(Counter.collection.collectionName))
    ? await Counter.collection.countDocuments({ key: { $exists: false } })
    : 0;
  if (oldCounters) (strict ? errors : warnings).push({ code: 'LEGACY_COUNTERS_REMAIN', count: oldCounters });
  return { ok: errors.length === 0, strict, tenantId: tenant?._id || null, systemCollections, collections, errors, warnings };
}

async function executeMigration(tenantId) {
  await ensureCollections();
  const backfill = await backfillTenantId(tenantId);
  const createdIndexes = await createTenantIndexes();
  const createdSystemIndexes = await createSystemIndexes();
  const droppedIndexes = await dropLegacyGlobalUniqueIndexes();
  const verification = await verifyTenantData({ strict: true });
  return { backfill, droppedIndexes, createdIndexes, createdSystemIndexes, verification };
}

async function main() {
  const mode = parseMode(process.argv.slice(2));
  if (!env.mongoUri) throw new Error('MONGO_URI is required');
  await mongoose.connect(env.mongoUri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });

  try {
    if (mode === 'verify' || mode === 'strict') {
      const report = await verifyTenantData({ strict: mode === 'strict' });
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
      return;
    }

    const preflight = await runPreflight();
    const report = {
      mode,
      tenant: preflight.tenant ? { id: preflight.tenant._id, name: preflight.tenant.name } : null,
      blockers: preflight.blockers,
      warnings: preflight.warnings,
      collections: [],
    };

    if (preflight.blockers.length) {
      console.error(JSON.stringify(report, null, 2));
      process.exitCode = 2;
      return;
    }

    if (mode === 'dry-run') {
      for (const Model of MODELS) {
        const collection = Model.collection;
        report.collections.push({
          collection: collection.collectionName,
          documents: await collection.countDocuments({}),
          toBackfill: Model === AuditLog
            ? 0
            : await collection.countDocuments({ $or: [{ tenantId: { $exists: false } }, { tenantId: null }] }),
          intentionallyUnscoped: Model === AuditLog
            ? await collection.countDocuments({ $or: [{ tenantId: { $exists: false } }, { tenantId: null }] })
            : 0,
        });
      }
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    report.result = await executeMigration(preflight.tenant._id);
    console.log(JSON.stringify(report, null, 2));
    if (!report.result.verification.ok) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error('[tenant-data-migration] failed:', err);
    process.exitCode = 1;
    await mongoose.disconnect().catch(() => {});
  });
}

module.exports = {
  MODELS,
  SYSTEM_MODELS,
  runPreflight,
  backfillTenantId,
  migrateCounterDocuments,
  dropLegacyGlobalUniqueIndexes,
  createTenantIndexes,
  createSystemIndexes,
  verifyTenantData,
  executeMigration,
};
