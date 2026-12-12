const mongoose = require('mongoose');
const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const { User, Employee, Organization, Department, Designation, Tenant, TenantMembership } = require('../../src/models');
const { runMigration, verifyMigration, buildMembershipOp, loadOrganizationForNaming } = require('../../src/migrations/migrateDefaultTenant');

beforeAll(async () => {
  await connectTestDB({ createDefaultTenant: false });
  // The migration relies on unique indexes being in place (it also builds
  // them itself under --execute; building them here mirrors a deployed app
  // where autoIndex already created them).
  await Tenant.init();
  await TenantMembership.init();
});

afterAll(async () => {
  await disconnectTestDB();
});

afterEach(async () => {
  await clearTestDB({ createDefaultTenant: false });
});

const oid = () => new mongoose.Types.ObjectId();

// A small, realistic single-tenant HRMS dataset: one organization, a
// SUPER_ADMIN login with no employee profile, and HR/manager/employee logins
// that each own an Employee record.
async function seedHrms() {
  await Organization.create({ name: 'Ubitech Solutions Pvt. Ltd.' });
  const dept = await Department.create({ name: 'Engineering', code: 'ENG' });
  const designation = await Designation.create({ name: 'Engineer', code: 'ENG1', department: dept._id });

  const mkEmployee = (n, email) =>
    Employee.create({
      employeeId: `EMP000${n}`,
      firstName: `First${n}`,
      lastName: `Last${n}`,
      email,
      joiningDate: new Date('2024-01-01'),
      department: dept._id,
      designation: designation._id,
    });
  const [hrEmp, mgrEmp, empEmp] = await Promise.all([mkEmployee(1, 'hr@test.com'), mkEmployee(2, 'mgr@test.com'), mkEmployee(3, 'emp@test.com')]);

  const users = await User.create([
    { email: 'admin@test.com', passwordHash: 'x', role: 'SUPER_ADMIN' },
    { email: 'hr@test.com', passwordHash: 'x', role: 'HR_ADMIN', employee: hrEmp._id },
    { email: 'mgr@test.com', passwordHash: 'x', role: 'MANAGER', employee: mgrEmp._id },
    { email: 'emp@test.com', passwordHash: 'x', role: 'EMPLOYEE', employee: empEmp._id, isActive: false },
  ]);
  return { users, employees: [hrEmp, mgrEmp, empEmp], dept, designation };
}

// Serialises every pre-existing collection so a test can prove the
// migration changed none of them.
async function snapshotExisting() {
  const read = (Model, select = '') => Model.find().select(select).sort({ _id: 1 }).lean();
  return JSON.stringify({
    users: await read(User, '+passwordHash +failedLoginAttempts +lockUntil +passwordResetToken +passwordResetExpires'),
    employees: await read(Employee),
    organizations: await read(Organization),
    departments: await read(Department),
    designations: await read(Designation),
  });
}

describe('default tenant migration', () => {
  describe('dry-run (default)', () => {
    it('reports the plan and writes nothing', async () => {
      await seedHrms();

      const report = await runMigration({ execute: false });

      expect(report.mode).toBe('DRY-RUN');
      expect(report.status).toBe('OK');
      expect(report.tenant).toEqual({ action: 'WOULD_CREATE', name: 'Ubitech Solutions Pvt. Ltd.', slug: 'ubitech-solutions-pvt-ltd' });
      expect(report.memberships).toMatchObject({ usersTotal: 4, alreadyMember: 0, toCreate: 4, created: 0 });
      expect(await Tenant.countDocuments()).toBe(0);
      expect(await TenantMembership.countDocuments()).toBe(0);
    });

    it('reports NO_USERS_TO_MIGRATE on an empty database (changed in the review: it used to report OK)', async () => {
      const report = await runMigration({ execute: false });
      expect(report.status).toBe('BLOCKED');
      expect(report.blockers.map((b) => b.code)).toEqual(['NO_USERS_TO_MIGRATE']);
    });
  });

  describe('--execute', () => {
    it('creates the default tenant and one mirrored membership per user, and verifies', async () => {
      const { users, employees } = await seedHrms();

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('OK');
      expect(report.tenant.action).toBe('CREATED');
      expect(report.memberships).toMatchObject({ usersTotal: 4, created: 4, conflicts: [] });
      expect(report.verification.passed).toBe(true);
      expect(report.verification.checks.filter((c) => !c.ok)).toEqual([]);

      const tenant = await Tenant.findOne();
      expect(tenant).toMatchObject({ name: 'Ubitech Solutions Pvt. Ltd.', slug: 'ubitech-solutions-pvt-ltd', status: 'ACTIVE', isDefault: true, type: 'CORPORATE' });
      expect(tenant.products.toObject()).toEqual(['HRMS']);

      const memberships = await TenantMembership.find({ tenant: tenant._id });
      expect(memberships).toHaveLength(4);
      const byUser = new Map(memberships.map((m) => [String(m.user), m]));
      for (const user of users) {
        const m = byUser.get(String(user._id));
        expect(m.role).toBe(user.role); // roles carried over unchanged
        expect(String(m.employee || '')).toBe(String(user.employee || ''));
        expect(m.status).toBe('ACTIVE'); // account on/off stays User.isActive
        expect(m.source).toBe('MIGRATION');
      }
      // SUPER_ADMIN stays an organization-level role.
      expect(byUser.get(String(users[0]._id)).role).toBe('SUPER_ADMIN');
      expect(employees).toHaveLength(3);
    });

    it('does not modify any pre-existing collection', async () => {
      await seedHrms();
      const before = await snapshotExisting();

      await runMigration({ execute: true });

      expect(await snapshotExisting()).toBe(before);
    });

    it('is idempotent: a rerun creates nothing and touches no membership', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      const membershipsBefore = JSON.stringify(await TenantMembership.find().sort({ _id: 1 }).lean());
      const tenantBefore = JSON.stringify(await Tenant.find().lean());

      const second = await runMigration({ execute: true });

      expect(second.status).toBe('OK');
      expect(second.tenant.action).toBe('EXISTS');
      expect(second.memberships).toMatchObject({ alreadyMember: 4, toCreate: 0, created: 0 });
      expect(JSON.stringify(await TenantMembership.find().sort({ _id: 1 }).lean())).toBe(membershipsBefore); // incl. updatedAt
      expect(JSON.stringify(await Tenant.find().lean())).toBe(tenantBefore);
    });

    it('never overwrites a membership that was changed after the first run', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.updateOne({ user: users[1]._id }, { role: 'EMPLOYEE', status: 'SUSPENDED' });

      const report = await runMigration({ execute: true });

      const m = await TenantMembership.findOne({ user: users[1]._id });
      expect(m.role).toBe('EMPLOYEE');
      expect(m.status).toBe('SUSPENDED');
      expect(report.status).toBe('OK'); // a legitimate divergence is only a warning
      expect(report.verification.checks.find((c) => c.name.startsWith('memberships mirror')).ok).toBe(false);
      // ...but the pre-cutover gate refuses it (role differs AND membership is SUSPENDED).
      expect((await verifyMigration({ strict: true })).passed).toBe(false);
    });

    it('resumes an interrupted run (tenant exists, only some memberships written)', async () => {
      const { users } = await seedHrms();
      const tenant = await Tenant.create({ name: 'Ubitech', slug: 'ubitech', status: 'ACTIVE', isDefault: true });
      await TenantMembership.create({ user: users[0]._id, tenant: tenant._id, role: 'SUPER_ADMIN', source: 'MIGRATION' });

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('OK');
      expect(report.tenant.action).toBe('EXISTS');
      expect(report.memberships).toMatchObject({ alreadyMember: 1, toCreate: 3, created: 3 });
      expect(await TenantMembership.countDocuments()).toBe(4);
      expect(await Tenant.countDocuments()).toBe(1);
    });

    it('the bulk upsert itself leaves an existing membership untouched (protects against a race with another writer)', async () => {
      // syncMemberships already skips users that have a membership, so this
      // exercises the second layer directly: even if an op is sent for a
      // (user, tenant) that gained a membership in the meantime, it must
      // neither change it nor bump updatedAt.
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      const tenant = await Tenant.findOne();
      await TenantMembership.updateOne({ user: users[1]._id }, { role: 'EMPLOYEE', status: 'SUSPENDED' });
      const before = await TenantMembership.findOne({ user: users[1]._id }).lean();

      const result = await TenantMembership.bulkWrite([buildMembershipOp({ ...users[1].toObject(), role: 'HR_ADMIN' }, tenant._id)], { ordered: false });

      expect(result.upsertedCount).toBe(0);
      expect(result.matchedCount).toBe(1);
      expect(await TenantMembership.findOne({ user: users[1]._id }).lean()).toEqual(before); // incl. updatedAt
    });

    it('picks up a user added after the first run', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      await User.create({ email: 'late@test.com', passwordHash: 'x', role: 'HR_ADMIN' });

      const report = await runMigration({ execute: true });

      expect(report.memberships).toMatchObject({ alreadyMember: 4, created: 1 });
      expect(await TenantMembership.countDocuments()).toBe(5);
    });

    it('handles several batches (more users than one bulk write)', async () => {
      await Organization.create({ name: 'Big Org' });
      const total = 1203;
      await User.insertMany(
        Array.from({ length: total }, (_, i) => ({ email: `u${i}@test.com`, passwordHash: 'x', role: i === 0 ? 'SUPER_ADMIN' : 'EMPLOYEE' }))
      );

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('OK');
      expect(report.memberships.created).toBe(total);
      expect(await TenantMembership.countDocuments()).toBe(total);
      expect((await verifyMigration()).passed).toBe(true);
    });

    it('two runs at the same time still produce one tenant and no duplicate memberships', async () => {
      await seedHrms();

      const [a, b] = await Promise.all([runMigration({ execute: true }), runMigration({ execute: true })]);

      expect([a.status, b.status]).not.toContain('BLOCKED');
      expect(await Tenant.countDocuments()).toBe(1);
      expect(await TenantMembership.countDocuments()).toBe(4);
      expect((await verifyMigration()).passed).toBe(true);
    });

    it('falls back to a generic tenant name when there is no organization', async () => {
      await User.create({ email: 'admin@test.com', passwordHash: 'x', role: 'SUPER_ADMIN' });
      await runMigration({ execute: true });
      expect(await Tenant.findOne()).toMatchObject({ name: 'Default Organization', slug: 'default-organization' });
    });

    it('strict verification requires an enabled HR or Super Admin account', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await User.updateMany({ _id: { $in: [users[0]._id, users[1]._id] } }, { $set: { isActive: false } });

      const plain = await verifyMigration();
      const strict = await verifyMigration({ strict: true });
      const plainCheck = plain.checks.find((check) => check.name === 'at least one active organization administrator');
      const strictCheck = strict.checks.find((check) => check.name === 'at least one active organization administrator');

      expect(plainCheck.ok).toBe(false);
      expect(plainCheck.severity).toBe('warn');
      expect(strictCheck.ok).toBe(false);
      expect(strictCheck.severity).toBe('error');
      expect(strict.passed).toBe(false);
    });
  });

  describe('preflight blockers (nothing may be written)', () => {
    it('blocks when a user has a role that cannot be mapped', async () => {
      await seedHrms();
      // Bypass the schema enum the way a legacy document would exist.
      await User.collection.insertOne({ email: 'legacy@test.com', passwordHash: 'x', role: 'AUDITOR', isActive: true, createdAt: new Date(), updatedAt: new Date() });

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('BLOCKED');
      expect(report.blockers.map((b) => b.code)).toContain('UNMAPPABLE_ROLE');
      expect(await Tenant.countDocuments()).toBe(0);
      expect(await TenantMembership.countDocuments()).toBe(0);
    });

    it('blocks when two logins point at the same employee', async () => {
      const { employees } = await seedHrms();
      await User.collection.insertOne({ email: 'dup@test.com', passwordHash: 'x', role: 'EMPLOYEE', employee: employees[0]._id, isActive: true, createdAt: new Date(), updatedAt: new Date() });

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('BLOCKED');
      expect(report.blockers.map((b) => b.code)).toContain('DUPLICATE_EMPLOYEE_LINKS');
      expect(await TenantMembership.countDocuments()).toBe(0);
    });

    it('blocks when more than one tenant already exists', async () => {
      await seedHrms();
      await Tenant.collection.insertMany([
        { name: 'One', slug: 'one', isDefault: true, status: 'ACTIVE', products: ['HRMS'], type: 'CORPORATE' },
        { name: 'Two', slug: 'two', isDefault: false, status: 'ACTIVE', products: ['HRMS'], type: 'CORPORATE' },
      ]);

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('BLOCKED');
      expect(report.blockers.map((b) => b.code)).toContain('UNEXPECTED_TENANT_STATE');
      expect(await TenantMembership.countDocuments()).toBe(0);
    });

    it('blocks when the only tenant is not the default one', async () => {
      await seedHrms();
      await Tenant.collection.insertOne({ name: 'Other', slug: 'other', isDefault: false, status: 'ACTIVE', products: ['HRMS'], type: 'CORPORATE' });

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('BLOCKED');
      expect(await TenantMembership.countDocuments()).toBe(0);
    });

    describe('existing default tenant must be an active corporate HRMS tenant', () => {
      const baseTenant = { name: 'Existing', slug: 'existing', isDefault: true, status: 'ACTIVE', type: 'CORPORATE', products: ['HRMS'] };

      it.each([
        ['PROVISIONING status', { status: 'PROVISIONING' }, 'status is "PROVISIONING"'],
        ['SUSPENDED status', { status: 'SUSPENDED' }, 'status is "SUSPENDED"'],
        ['SCHOOL type', { type: 'SCHOOL' }, 'type is "SCHOOL"'],
        ['no HRMS product', { products: ['EDUCATION'] }, 'expected to include "HRMS"'],
        ['empty products', { products: [] }, 'expected to include "HRMS"'],
      ])('blocks before writing anything when the existing tenant has %s', async (_label, override, expectedProblem) => {
        await seedHrms();
        await Tenant.collection.insertOne({ ...baseTenant, ...override });

        const report = await runMigration({ execute: true });

        expect(report.status).toBe('BLOCKED');
        const blocker = report.blockers.find((b) => b.code === 'INVALID_EXISTING_TENANT');
        expect(blocker).toBeDefined();
        expect(blocker.details[0].problems.join(' | ')).toContain(expectedProblem);
        expect(await TenantMembership.countDocuments()).toBe(0);
        expect(await Tenant.countDocuments()).toBe(1); // nothing created either
        expect(report.memberships).toBeNull(); // never reached the membership step
      });

      it('reports every problem at once', async () => {
        await seedHrms();
        await Tenant.collection.insertOne({ ...baseTenant, status: 'SUSPENDED', type: 'COLLEGE', products: ['EDUCATION'] });

        const report = await runMigration({ execute: false });

        const problems = report.blockers.find((b) => b.code === 'INVALID_EXISTING_TENANT').details[0].problems;
        expect(problems).toHaveLength(3);
      });

      it('accepts an existing active corporate tenant that has HRMS among other products', async () => {
        await seedHrms();
        await Tenant.collection.insertOne({ ...baseTenant, products: ['HRMS', 'EDUCATION'] });

        const report = await runMigration({ execute: true });

        expect(report.status).toBe('OK');
        expect(report.memberships.created).toBe(4);
      });
    });

    it('blocks (NO_USERS_TO_MIGRATE) and writes nothing when there are no users, even with an organization', async () => {
      await Organization.create({ name: 'Empty Co' });

      const report = await runMigration({ execute: true });

      expect(report.status).toBe('BLOCKED');
      expect(report.blockers.map((b) => b.code)).toContain('NO_USERS_TO_MIGRATE');
      expect(await Tenant.countDocuments()).toBe(0);
      expect(await TenantMembership.countDocuments()).toBe(0);
    });

    it('still reports other blockers alongside NO_USERS_TO_MIGRATE', async () => {
      await Tenant.collection.insertMany([
        { name: 'One', slug: 'one', isDefault: true, status: 'ACTIVE', type: 'CORPORATE', products: ['HRMS'] },
        { name: 'Two', slug: 'two', isDefault: false, status: 'ACTIVE', type: 'CORPORATE', products: ['HRMS'] },
      ]);
      const report = await runMigration({ execute: true });
      expect(report.blockers.map((b) => b.code).sort()).toEqual(['NO_USERS_TO_MIGRATE', 'UNEXPECTED_TENANT_STATE']);
    });

    describe('multiple Organization documents', () => {
      const makeOrgs = async () => {
        const older = await Organization.create({ name: 'Older Co' });
        await Organization.collection.updateOne({ _id: older._id }, { $set: { createdAt: new Date('2024-01-01T00:00:00Z') } }); // raw: Mongoose treats createdAt as immutable
        const newer = await Organization.create({ name: 'Newer Co' });
        await Organization.collection.updateOne({ _id: newer._id }, { $set: { createdAt: new Date('2025-06-01T00:00:00Z') } });
        return { older, newer };
      };

      it('blocks instead of picking the oldest, and lists id, name and createdAt of each', async () => {
        await seedHrms(); // creates one organization of its own
        const { older, newer } = await makeOrgs();

        const report = await runMigration({ execute: true });

        expect(report.status).toBe('BLOCKED');
        const blocker = report.blockers.find((b) => b.code === 'MULTIPLE_ORGANIZATIONS');
        expect(blocker).toBeDefined();
        expect(blocker.details).toHaveLength(3);
        expect(blocker.details.map((d) => d.name)).toEqual(expect.arrayContaining(['Ubitech Solutions Pvt. Ltd.', 'Older Co', 'Newer Co']));
        const olderEntry = blocker.details.find((d) => d.name === 'Older Co');
        expect(olderEntry.id).toBe(String(older._id));
        expect(olderEntry.createdAt).toEqual(new Date('2024-01-01T00:00:00Z'));
        expect(blocker.details.find((d) => d.name === 'Newer Co').id).toBe(String(newer._id));
        // nothing was written: no tenant (so no tenant named after any of them) and no memberships
        expect(await Tenant.countDocuments()).toBe(0);
        expect(await TenantMembership.countDocuments()).toBe(0);
      });

      it('is a blocker in dry-run too, and no longer just a warning', async () => {
        await User.create({ email: 'a@test.com', passwordHash: 'x', role: 'SUPER_ADMIN' });
        await makeOrgs();

        const report = await runMigration({ execute: false });

        expect(report.status).toBe('BLOCKED');
        expect(report.blockers.map((b) => b.code)).toEqual(['MULTIPLE_ORGANIZATIONS']);
        expect(report.warnings).toEqual([]);
        expect(report.tenant).toBeNull();
      });

      it('proceeds normally with exactly one organization, and names the tenant after it', async () => {
        await Organization.create({ name: 'Only Co' });
        await User.create({ email: 'a@test.com', passwordHash: 'x', role: 'SUPER_ADMIN' });
        const report = await runMigration({ execute: true });
        expect(report.status).toBe('OK');
        expect(await Tenant.findOne()).toMatchObject({ name: 'Only Co' });
      });

      it('loadOrganizationForNaming never chooses between several organizations', async () => {
        await expect(loadOrganizationForNaming()).resolves.toBeNull();
        await makeOrgs();
        await expect(loadOrganizationForNaming()).rejects.toMatchObject({ code: 'MULTIPLE_ORGANIZATIONS' });
        await Organization.deleteOne({ name: 'Newer Co' });
        await expect(loadOrganizationForNaming()).resolves.toMatchObject({ name: 'Older Co' });
      });
    });

    it('a blocked dry-run reports the same blockers', async () => {
      await User.collection.insertOne({ email: 'legacy@test.com', passwordHash: 'x', role: 'AUDITOR', isActive: true, createdAt: new Date(), updatedAt: new Date() });
      const report = await runMigration({ execute: false });
      expect(report.status).toBe('BLOCKED');
    });
  });

  describe('single-tenant mode', () => {
    it('allows the first tenant and rejects a second one', async () => {
      await expect(Tenant.create({ name: 'First', slug: 'first' })).resolves.toBeDefined();
      await expect(Tenant.create({ name: 'Second', slug: 'second' })).rejects.toMatchObject({ code: 'SINGLE_TENANT_MODE' });
      expect(await Tenant.countDocuments()).toBe(1);
    });
  });

  describe('database-level constraints', () => {
    it('rejects a duplicate (user, tenant) membership', async () => {
      const tenantId = oid();
      const userId = oid();
      await TenantMembership.create({ user: userId, tenant: tenantId, role: 'EMPLOYEE', source: 'ADMIN' });
      await expect(TenantMembership.create({ user: userId, tenant: tenantId, role: 'HR_ADMIN', source: 'ADMIN' })).rejects.toMatchObject({ code: 11000 });
    });

    it('rejects two logins for one employee in the same tenant, but allows many with no employee', async () => {
      const tenantId = oid();
      const employeeId = oid();
      await TenantMembership.create({ user: oid(), tenant: tenantId, role: 'EMPLOYEE', employee: employeeId, source: 'ADMIN' });
      await expect(TenantMembership.create({ user: oid(), tenant: tenantId, role: 'EMPLOYEE', employee: employeeId, source: 'ADMIN' })).rejects.toMatchObject({ code: 11000 });

      await TenantMembership.create({ user: oid(), tenant: tenantId, role: 'HR_ADMIN', source: 'ADMIN' });
      await expect(TenantMembership.create({ user: oid(), tenant: tenantId, role: 'HR_ADMIN', source: 'ADMIN' })).resolves.toBeDefined();
    });

    it('allows the same employee id in different tenants', async () => {
      const employeeId = oid();
      await TenantMembership.create({ user: oid(), tenant: oid(), role: 'EMPLOYEE', employee: employeeId, source: 'ADMIN' });
      await expect(TenantMembership.create({ user: oid(), tenant: oid(), role: 'EMPLOYEE', employee: employeeId, source: 'ADMIN' })).resolves.toBeDefined();
    });

    it('allows at most one default tenant and unique slugs at the database level', async () => {
      await Tenant.collection.insertOne({ name: 'A', slug: 'a', isDefault: true });
      await expect(Tenant.collection.insertOne({ name: 'B', slug: 'b', isDefault: true })).rejects.toMatchObject({ code: 11000 });
      await expect(Tenant.collection.insertOne({ name: 'A2', slug: 'a', isDefault: false })).rejects.toMatchObject({ code: 11000 });
      // Tenants without an externalOrgId do not collide with each other.
      await expect(Tenant.collection.insertMany([{ name: 'C', slug: 'c' }, { name: 'D', slug: 'd' }])).resolves.toBeDefined();
    });
  });

  describe('verifyMigration', () => {
    it('fails on a database that has not been migrated', async () => {
      await seedHrms();
      const result = await verifyMigration();
      expect(result.passed).toBe(false);
    });

    it('passes after a successful migration', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      const result = await verifyMigration();
      expect(result.passed).toBe(true);
      // All six declared indexes are physically present.
      expect(result.checks.filter((c) => c.name.startsWith('index ')).every((c) => c.ok)).toBe(true);
      expect(result.checks.filter((c) => c.name.startsWith('index '))).toHaveLength(6);
    });

    it('detects a user that lost its membership', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.deleteOne({ user: users[2]._id });

      const result = await verifyMigration();

      expect(result.passed).toBe(false);
      expect(result.checks.find((c) => c.name.startsWith('every user has a membership')).ok).toBe(false);
    });

    it('detects a membership whose user no longer exists', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await User.deleteOne({ _id: users[3]._id });

      const result = await verifyMigration();

      expect(result.passed).toBe(false);
      expect(result.checks.find((c) => c.name.startsWith('no membership points at a missing user')).ok).toBe(false);
    });

    it('fails when the default tenant was changed to a non-corporate type or lost HRMS', async () => {
      await seedHrms();
      await runMigration({ execute: true });

      await Tenant.collection.updateOne({}, { $set: { type: 'SCHOOL' } });
      let result = await verifyMigration();
      expect(result.passed).toBe(false);
      expect(result.checks.find((c) => c.name === 'default tenant type is CORPORATE').ok).toBe(false);

      await Tenant.collection.updateOne({}, { $set: { type: 'CORPORATE', products: ['EDUCATION'] } });
      result = await verifyMigration();
      expect(result.passed).toBe(false);
      expect(result.checks.find((c) => c.name === 'default tenant has the HRMS product').ok).toBe(false);
    });

    it('warns (without failing) when no active SUPER_ADMIN membership exists', async () => {
      await User.create({ email: 'hr@test.com', passwordHash: 'x', role: 'HR_ADMIN' });
      await runMigration({ execute: true });

      const result = await verifyMigration();

      expect(result.passed).toBe(true);
      expect(result.checks.find((c) => c.name.startsWith('at least one active SUPER_ADMIN'))).toMatchObject({ ok: false, severity: 'warn' });
    });
  });

  describe('strict pre-cutover verification', () => {
    const mirrorCheck = (result) => result.checks.find((c) => c.name.startsWith('memberships mirror'));

    it('passes right after a clean migration', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      const result = await verifyMigration({ strict: true });
      expect(result.passed).toBe(true);
      expect(mirrorCheck(result)).toMatchObject({ ok: true, severity: 'error' });
    });

    it('fails when a membership role differs from the legacy User role, while plain verify only warns', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.updateOne({ user: users[1]._id }, { role: 'EMPLOYEE' });

      expect((await verifyMigration()).passed).toBe(true);
      const strict = await verifyMigration({ strict: true });
      expect(strict.passed).toBe(false);
      expect(mirrorCheck(strict)).toMatchObject({ ok: false, severity: 'error' });
      expect(mirrorCheck(strict).detail).toContain(String(users[1]._id)); // tells the operator which user
    });

    it('fails when a membership employee link differs from the legacy User employee', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.updateOne({ user: users[1]._id }, { employee: null }); // legacy User still points at an Employee

      expect((await verifyMigration()).passed).toBe(true); // plain verify: warning only
      const strict = await verifyMigration({ strict: true });
      expect(strict.passed).toBe(false);
      expect(mirrorCheck(strict).detail).toContain(String(users[1]._id));
    });

    it('fails when the legacy User gained an employee link after migration', async () => {
      const { users, employees } = await seedHrms();
      await runMigration({ execute: true });
      // users[0] is the SUPER_ADMIN without an employee profile; the old flow links one.
      await User.updateOne({ _id: users[0]._id }, { employee: employees[0]._id });

      const strict = await verifyMigration({ strict: true });

      expect(strict.passed).toBe(false);
      expect(mirrorCheck(strict).detail).toContain(String(users[0]._id));
    });

    it('fails when the legacy User was changed after migration (the cutover-window hazard)', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await User.updateOne({ _id: users[2]._id }, { role: 'HR_ADMIN' }); // role changed through the old flow

      const strict = await verifyMigration({ strict: true });

      expect(strict.passed).toBe(false);
      expect(mirrorCheck(strict).detail).toContain(String(users[2]._id));
    });

    it('fails when a user was created after migration without a membership', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      await User.create({ email: 'new-hire@test.com', passwordHash: 'x', role: 'EMPLOYEE' }); // legacy employee-creation path

      const strict = await verifyMigration({ strict: true });

      expect(strict.passed).toBe(false);
      expect(strict.checks.find((c) => c.name.startsWith('every user has a membership')).ok).toBe(false);
    });

    it('never modifies data and never repairs a mismatch by itself', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.updateOne({ user: users[1]._id }, { role: 'EMPLOYEE' });
      const before = JSON.stringify(await TenantMembership.find().sort({ _id: 1 }).lean());

      await verifyMigration({ strict: true });
      await runMigration({ execute: true }); // even a rerun must leave the divergent membership alone

      expect(JSON.stringify(await TenantMembership.find().sort({ _id: 1 }).lean())).toBe(before);
    });
  });

  describe('strict verification: membership status and dangling employees', () => {
    const check = (result, prefix) => result.checks.find((c) => c.name.startsWith(prefix));

    it('ACTIVE memberships pass strict verification', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      const result = await verifyMigration({ strict: true });
      expect(result.passed).toBe(true);
      expect(check(result, 'every membership is ACTIVE')).toMatchObject({ ok: true, severity: 'error' });
    });

    it.each(['SUSPENDED', 'REMOVED'])('a %s membership fails strict but only warns in plain verification', async (status) => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.updateOne({ user: users[2]._id }, { status });

      const plain = await verifyMigration();
      expect(plain.passed).toBe(true);
      expect(check(plain, 'every membership is ACTIVE')).toMatchObject({ ok: false, severity: 'warn' });

      const strict = await verifyMigration({ strict: true });
      expect(strict.passed).toBe(false);
      const c = check(strict, 'every membership is ACTIVE');
      expect(c).toMatchObject({ ok: false, severity: 'error' });
      expect(c.detail).toContain(`${status}: 1`);
      expect(c.detail).toContain(String(users[2]._id));
      expect(c.userIds).toEqual([String(users[2]._id)]);
    });

    it('reports every non-ACTIVE membership, grouped by status', async () => {
      const { users } = await seedHrms();
      await runMigration({ execute: true });
      await TenantMembership.updateOne({ user: users[1]._id }, { status: 'SUSPENDED' });
      await TenantMembership.updateOne({ user: users[2]._id }, { status: 'REMOVED' });
      await TenantMembership.updateOne({ user: users[3]._id }, { status: 'REMOVED' });

      const c = check(await verifyMigration({ strict: true }), 'every membership is ACTIVE');

      expect(c.ok).toBe(false);
      expect(c.detail).toContain('REMOVED: 2');
      expect(c.detail).toContain('SUSPENDED: 1');
      expect(c.userIds.sort()).toEqual([users[1], users[2], users[3]].map((u) => String(u._id)).sort());
    });

    it('a dangling employee reference is a warning normally and an error in strict mode, naming the affected users', async () => {
      const { users, employees } = await seedHrms();
      await runMigration({ execute: true });
      await Employee.deleteOne({ _id: employees[0]._id }); // belongs to users[1]
      await Employee.deleteOne({ _id: employees[1]._id }); // belongs to users[2]

      const plain = await verifyMigration();
      expect(plain.passed).toBe(true);
      expect(check(plain, 'no membership points at a missing employee')).toMatchObject({ ok: false, severity: 'warn' });

      const strict = await verifyMigration({ strict: true });
      expect(strict.passed).toBe(false);
      const c = check(strict, 'no membership points at a missing employee');
      expect(c).toMatchObject({ ok: false, severity: 'error' });
      expect(c.detail).toContain('dangling employee links: 2');
      expect(c.detail).toContain(String(users[1]._id));
      expect(c.detail).toContain(String(users[2]._id));
      expect(c.userIds.sort()).toEqual([users[1], users[2]].map((u) => String(u._id)).sort());
    });

    it('lists at most ten users in the text but keeps every id in userIds', async () => {
      await Organization.create({ name: 'Big Dangling Co' });
      const total = 13;
      const ghostEmployees = Array.from({ length: total }, () => oid()); // employees that never existed
      await User.insertMany(
        ghostEmployees.map((employee, i) => ({ email: `g${i}@test.com`, passwordHash: 'x', role: i === 0 ? 'SUPER_ADMIN' : 'EMPLOYEE', employee }))
      );
      await runMigration({ execute: true });

      const c = check(await verifyMigration({ strict: true }), 'no membership points at a missing employee');

      expect(c.ok).toBe(false);
      expect(c.userIds).toHaveLength(total);
      expect(c.detail).toContain('and 3 more');
    });

    it('passes when no membership is dangling or non-ACTIVE (a clean migration)', async () => {
      await seedHrms();
      await runMigration({ execute: true });
      const strict = await verifyMigration({ strict: true });
      expect(check(strict, 'no membership points at a missing employee')).toMatchObject({ ok: true, severity: 'error' });
      expect(strict.passed).toBe(true);
    });
  });

  describe('exact index verification', () => {
    const indexCheck = (result, name) => result.checks.find((c) => c.name.endsWith(`.${name}`));

    // Replaces a correctly built index with one that has the same name but a
    // different definition, runs the assertion, and always restores it.
    async function withTamperedIndex(model, name, replacement, assertion) {
      await model.collection.dropIndex(name);
      await model.collection.createIndex(replacement.key, { name, ...replacement.options });
      try {
        await assertion();
      } finally {
        await model.collection.dropIndex(name);
        await model.createIndexes();
      }
    }

    beforeEach(async () => {
      await seedHrms();
      await runMigration({ execute: true });
    });

    it('passes when every index matches its specification exactly', async () => {
      const result = await verifyMigration();
      const idx = result.checks.filter((c) => c.name.startsWith('index '));
      expect(idx).toHaveLength(6);
      expect(idx.every((c) => c.ok)).toBe(true);
    });

    it('fails an index that has the right name but the wrong key', async () => {
      await withTamperedIndex(Tenant, 'tenant_slug_unique', { key: { name: 1 }, options: { unique: true } }, async () => {
        const result = await verifyMigration();
        const check = indexCheck(result, 'tenant_slug_unique');
        expect(check.ok).toBe(false);
        expect(check.detail).toContain('key is {"name":1}');
        expect(result.passed).toBe(false);
      });
      expect((await verifyMigration()).passed).toBe(true); // restored
    });

    it('fails an index whose key order is different', async () => {
      await withTamperedIndex(TenantMembership, 'membership_user_tenant_unique', { key: { tenant: 1, user: 1 }, options: { unique: true } }, async () => {
        const check = indexCheck(await verifyMigration(), 'membership_user_tenant_unique');
        expect(check.ok).toBe(false);
        expect(check.detail).toContain('key is');
      });
    });

    it('fails an index that is not unique any more', async () => {
      await withTamperedIndex(Tenant, 'tenant_slug_unique', { key: { slug: 1 }, options: {} }, async () => {
        const check = indexCheck(await verifyMigration(), 'tenant_slug_unique');
        expect(check.ok).toBe(false);
        expect(check.detail).toContain('unique is false, expected true');
      });
    });

    it('fails an index with a wrong partialFilterExpression', async () => {
      await withTamperedIndex(
        Tenant,
        'tenant_single_default',
        { key: { isDefault: 1 }, options: { unique: true, partialFilterExpression: { isDefault: false } } },
        async () => {
          const check = indexCheck(await verifyMigration(), 'tenant_single_default');
          expect(check.ok).toBe(false);
          expect(check.detail).toContain('partialFilterExpression');
        }
      );
    });

    it('fails an index that lost its partialFilterExpression', async () => {
      await withTamperedIndex(
        TenantMembership,
        'membership_tenant_employee_unique',
        { key: { tenant: 1, employee: 1 }, options: { unique: true } },
        async () => {
          const check = indexCheck(await verifyMigration(), 'membership_tenant_employee_unique');
          expect(check.ok).toBe(false);
          expect(check.detail).toContain('partialFilterExpression is null');
        }
      );
    });

    it('reports a missing index as MISSING', async () => {
      await Tenant.collection.dropIndex('tenant_externalOrgId_unique');
      try {
        const check = indexCheck(await verifyMigration(), 'tenant_externalOrgId_unique');
        expect(check).toMatchObject({ ok: false, detail: 'MISSING' });
      } finally {
        await Tenant.createIndexes();
      }
    });
  });
});
