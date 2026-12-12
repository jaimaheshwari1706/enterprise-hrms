const { User, Tenant, TenantMembership } = require('../src/models');

async function ensureTestDefaultTenant() {
  let tenant = await Tenant.findOne({ isDefault: true });
  if (!tenant) {
    tenant = await Tenant.create({
      name: 'Test Organization',
      slug: 'test-organization',
      type: 'CORPORATE',
      status: 'ACTIVE',
      products: ['HRMS'],
      isDefault: true,
    });
  }
  return tenant;
}

async function createTestUser(userData) {
  const user = await User.create(userData);
  const tenant = await ensureTestDefaultTenant();
  await TenantMembership.findOneAndUpdate(
    { user: user._id, tenant: tenant._id },
    {
      $set: {
        role: userData.role,
        employee: userData.employee || null,
        status: 'ACTIVE',
        source: 'ADMIN',
      },
      $setOnInsert: { sessionVersion: 0 },
    },
    { upsert: true, new: true, runValidators: true }
  );
  return user;
}

module.exports = { createTestUser, ensureTestDefaultTenant };
