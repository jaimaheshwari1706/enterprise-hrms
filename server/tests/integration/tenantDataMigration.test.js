const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const {
  Tenant, Department, Counter, AuditLog, User, RefreshToken, TenantMembership, TenantSelection, TenantLock, Notification,
} = require('../../src/models');
const {
  MODELS,
  runPreflight,
  executeMigration,
  verifyTenantData,
} = require('../../src/migrations/migrateTenantData');
const { TENANT_SCOPED_COLLECTIONS } = require('../../src/models/plugins/tenantScoped');

let tenant;

beforeAll(async () => {
  await connectTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

beforeEach(async () => {
  tenant = await Tenant.findOne({ isDefault: true });
});

describe('Phase 1B tenant data migration', () => {
  it('keeps the tenant-scoped plugin collection allowlist in sync with migration coverage', () => {
    expect(MODELS.map((Model) => Model.collection.collectionName).sort())
      .toEqual([...TENANT_SCOPED_COLLECTIONS].sort());
  });
  it('blocks if a second tenant already exists', async () => {
    await Tenant.collection.insertOne({
      _id: new (require('mongoose').Types.ObjectId)(),
      name: 'Unexpected Tenant',
      slug: 'unexpected-tenant',
      type: 'CORPORATE',
      status: 'ACTIVE',
      products: ['HRMS'],
      isDefault: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const report = await runPreflight();
    expect(report.blockers.some((item) => item.code === 'SINGLE_TENANT_REQUIRED')).toBe(true);
  });

  it('backfills legacy documents, converts string counters, replaces global unique indexes and verifies', async () => {
    await Department.collection.createIndex({ code: 1 }, { unique: true, name: 'code_1' });
    await Department.collection.insertOne({
      name: 'Finance',
      code: 'FIN',
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
      updatedAt: new Date('2024-01-01T00:00:00.000Z'),
    });
    await Counter.collection.insertOne({
      _id: 'employeeId',
      seq: 14,
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
      updatedAt: new Date('2024-01-01T00:00:00.000Z'),
    });

    const preflight = await runPreflight();
    expect(preflight.blockers).toEqual([]);

    const result = await executeMigration(tenant._id);
    expect(result.verification.ok).toBe(true);

    const department = await Department.collection.findOne({ code: 'FIN' });
    expect(String(department.tenantId)).toBe(String(tenant._id));

    const counter = await Counter.collection.findOne({ tenantId: tenant._id, key: 'employeeId' });
    expect(counter).toBeTruthy();
    expect(counter.seq).toBe(14);
    expect(typeof counter._id).not.toBe('string');
    expect(await Counter.collection.countDocuments({ key: { $exists: false } })).toBe(0);

    const departmentIndexes = await Department.collection.indexes();
    expect(departmentIndexes.some((item) => item.name === 'code_1')).toBe(false);
    expect(departmentIndexes.some((item) => item.name === 'department_tenant_code_unique' && item.unique)).toBe(true);

    const verification = await verifyTenantData({ strict: true });
    expect(verification.ok).toBe(true);
    expect(verification.errors).toEqual([]);
  });

  it('preserves pre-tenant authentication audit events as intentionally unscoped', async () => {
    await AuditLog.collection.insertOne({
      action: 'LOGIN_FAILED',
      entityType: 'User',
      description: 'Legacy authentication event before tenant selection',
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
      updatedAt: new Date('2024-01-01T00:00:00.000Z'),
    });

    const result = await executeMigration(tenant._id);
    expect(result.verification.ok).toBe(true);

    const event = await AuditLog.collection.findOne({ action: 'LOGIN_FAILED' });
    expect(event).toBeTruthy();
    expect(event.tenantId).toBeUndefined();

    const auditSummary = result.verification.collections.find((item) => item.collection === 'auditlogs');
    expect(auditSummary.unscopedAuditEvents).toBe(1);
    expect(auditSummary.missingTenantId).toBe(0);
    const { runWithTenant } = require('../../src/utils/tenantScope');
    const visibleAuditEvents = await runWithTenant(tenant._id, async () => AuditLog.find({ action: 'LOGIN_FAILED' }));
    expect(visibleAuditEvents).toHaveLength(0);
  });

  it('merges a legacy string counter into an existing unscoped object-id counter without losing the higher sequence', async () => {
    const existingCounterId = new (require('mongoose').Types.ObjectId)();
    await Counter.collection.insertOne({ _id: 'employeeId', seq: 14 });
    await Counter.collection.insertOne({
      _id: existingCounterId,
      key: 'employeeId',
      seq: 22,
      tenantId: null,
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
      updatedAt: new Date('2024-01-01T00:00:00.000Z'),
    });

    const preflight = await runPreflight();
    expect(preflight.blockers).toEqual([]);
    const result = await executeMigration(tenant._id);
    expect(result.verification.ok).toBe(true);

    const counters = await Counter.collection.find({ key: 'employeeId' }).toArray();
    expect(counters).toHaveLength(1);
    expect(String(counters[0].tenantId)).toBe(String(tenant._id));
    expect(counters[0].seq).toBe(22);
    expect(String(counters[0]._id)).toBe(String(existingCounterId));
  });

  it('strict verification detects a drifted notification TTL index', async () => {
    await executeMigration(tenant._id);
    await Notification.collection.dropIndex('createdAt_1');
    await Notification.collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: 60, name: 'createdAt_1' });

    const verification = await verifyTenantData({ strict: true });
    expect(verification.ok).toBe(false);
    expect(verification.errors.some((item) => (
      item.code === 'MISSING_OR_DRIFTED_INDEXES'
      && item.collection === 'notifications'
      && item.indexes.includes('createdAt_1')
    ))).toBe(true);
  });

  it('creates and verifies all global/system model indexes with autoIndex disabled', async () => {
    const result = await executeMigration(tenant._id);
    expect(result.verification.ok).toBe(true);
    const expected = ['users', 'refreshtokens', 'tenants', 'tenantmemberships', 'tenantselections', 'tenantlocks'];
    expect(result.verification.systemCollections.map((item) => item.collection).sort()).toEqual(expected.sort());
    expect(result.verification.systemCollections.every((item) => item.indexesVerified)).toBe(true);
    for (const Model of [User, RefreshToken, Tenant, TenantMembership, TenantSelection, TenantLock]) {
      const actual = await Model.collection.indexes();
      for (const [keys, options] of Model.schema.indexes()) {
        const expectedName = options.name || Object.entries(keys).map(([key, direction]) => `${key}_${direction}`).join('_');
        expect(actual.some((item) => item.name === expectedName)).toBe(true);
      }
    }
    const notificationTtl = (await Notification.collection.indexes()).find((item) => item.key.createdAt === 1);
    expect(notificationTtl.expireAfterSeconds).toBe(180 * 24 * 60 * 60);
  });

});
