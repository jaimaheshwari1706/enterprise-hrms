const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const { TenantMembership, Tenant } = require('../../src/models');
const { hashPassword } = require('../../src/utils/password');
const { setMembershipStatus, countActiveAdmins, ensureMembership, ensureDefaultTenantForSetup } = require('../../src/services/membershipService');
const { createTestUser } = require('../helpers');

beforeAll(async () => connectTestDB());
afterAll(async () => disconnectTestDB());
afterEach(async () => clearTestDB());

async function createAdmin(email) {
  return createTestUser({ email, passwordHash: await hashPassword('Admin@123'), role: 'HR_ADMIN', isActive: true });
}

describe('Tenant membership administration safeguards', () => {
  it('does not reactivate or rewrite an existing membership when a seed helper is rerun', async () => {
    const admin = await createAdmin('suspended-admin@test.com');
    const tenant = await Tenant.findOne({ isDefault: true });
    const membership = await TenantMembership.findOne({ user: admin._id, tenant: tenant._id });
    membership.status = 'SUSPENDED';
    membership.sessionVersion = 7;
    await membership.save();

    const ensured = await ensureMembership({
      user: admin._id,
      tenant: tenant._id,
      role: 'HR_ADMIN',
      employee: null,
      source: 'ADMIN',
    });

    expect(ensured.status).toBe('SUSPENDED');
    expect(ensured.sessionVersion).toBe(7);
  });

  it('does not touch updatedAt when an existing membership is ensured again', async () => {
    const admin = await createAdmin('timestamps-admin@test.com');
    const tenant = await Tenant.findOne({ isDefault: true });
    const membership = await TenantMembership.findOne({ user: admin._id, tenant: tenant._id });
    const originalUpdatedAt = membership.updatedAt;

    await new Promise((resolve) => setTimeout(resolve, 20));
    const ensured = await ensureMembership({
      user: admin._id,
      tenant: tenant._id,
      role: 'HR_ADMIN',
      employee: null,
      source: 'ADMIN',
    });

    expect(ensured.updatedAt.getTime()).toBe(originalUpdatedAt.getTime());
  });

  it('does not silently reactivate a suspended default tenant from setup scripts', async () => {
    const admin = await createAdmin('tenant-owner@test.com');
    const tenant = await Tenant.findOne({ isDefault: true });
    tenant.status = 'SUSPENDED';
    await tenant.save();

    await expect(ensureDefaultTenantForSetup('New Label'))
      .rejects.toMatchObject({ code: 'DEFAULT_TENANT_NOT_READY' });
    expect((await Tenant.findById(tenant._id)).status).toBe('SUSPENDED');
    expect(admin).toBeTruthy();
  });

  it('refuses to silently change an existing membership role through a seed helper', async () => {
    const admin = await createAdmin('role-owner@test.com');
    const tenant = await Tenant.findOne({ isDefault: true });
    await expect(ensureMembership({ user: admin._id, tenant: tenant._id, role: 'SUPER_ADMIN' }))
      .rejects.toMatchObject({ code: 'MEMBERSHIP_CONFIGURATION_MISMATCH' });
    expect((await TenantMembership.findOne({ user: admin._id, tenant: tenant._id })).role).toBe('HR_ADMIN');
  });

  it('prevents suspension of the last active HR administrator', async () => {
    const admin = await createAdmin('last-admin@test.com');
    const tenant = await Tenant.findOne({ isDefault: true });
    await expect(setMembershipStatus({ userId: admin._id, tenantId: tenant._id, status: 'SUSPENDED' }))
      .rejects.toMatchObject({ code: 'LAST_TENANT_ADMIN', statusCode: 409 });
    const membership = await TenantMembership.findOne({ user: admin._id, tenant: tenant._id });
    expect(membership.status).toBe('ACTIVE');
    expect(membership.sessionVersion).toBe(0);
  });

  it('serializes concurrent last-admin suspensions so one administrator remains active', async () => {
    const first = await createAdmin('admin-one@test.com');
    const second = await createAdmin('admin-two@test.com');
    const tenant = await Tenant.findOne({ isDefault: true });

    const results = await Promise.allSettled([
      setMembershipStatus({ userId: first._id, tenantId: tenant._id, status: 'SUSPENDED' }),
      setMembershipStatus({ userId: second._id, tenantId: tenant._id, status: 'SUSPENDED' }),
    ]);

    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((item) => item.status === 'rejected')).toHaveLength(1);
    expect(await countActiveAdmins(tenant._id)).toBe(1);
  });
});
