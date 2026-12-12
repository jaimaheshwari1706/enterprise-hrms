const crypto = require('crypto');
const { Tenant, TenantMembership, TenantLock, RefreshToken, User, Employee, Faculty, Student } = require('../models');
const ApiError = require('../utils/ApiError');
const { runWithTenant } = require('../utils/tenantScope');
const logger = require('../utils/logger');

const ACTIVE_ADMIN_ROLES = ['HR_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const LOCK_LEASE_MS = 120000;
const LOCK_WAIT_MS = 5000;
const LOCK_RETRY_MS = 40;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireTenantLock(tenantId) {
  const owner = crypto.randomUUID();
  const deadline = Date.now() + LOCK_WAIT_MS;

  while (Date.now() < deadline) {
    const now = new Date();
    try {
      const lock = await TenantLock.findOneAndUpdate(
        {
          _id: tenantId,
          $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: { $exists: false } }],
        },
        { $set: { owner, lockedUntil: new Date(now.getTime() + LOCK_LEASE_MS) } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).lean();
      if (lock?.owner === owner) return { tenantId, owner };
    } catch (err) {
      // If another process owns the existing _id, an upsert attempts to
      // create the same key and MongoDB returns E11000. That is contention,
      // not an application error; retry until the bounded deadline.
      if (err.code !== 11000) throw err;
    }
    await sleep(LOCK_RETRY_MS);
  }

  throw new ApiError(409, 'Organization is busy. Please retry the operation.', null, 'TENANT_OPERATION_BUSY');
}

async function releaseTenantLock(lock) {
  if (!lock) return;
  await TenantLock.deleteOne({ _id: lock.tenantId, owner: lock.owner });
}

async function withTenantLock(tenantId, work) {
  const lock = await acquireTenantLock(tenantId);
  try {
    return await work();
  } finally {
    await releaseTenantLock(lock);
  }
}

async function getDefaultTenant({ requireActive = true } = {}) {
  const filter = { isDefault: true };
  if (requireActive) {
    filter.status = 'ACTIVE';
    filter.products = 'HRMS';
  }
  const tenant = await Tenant.findOne(filter);
  if (!tenant) {
    throw new ApiError(
      503,
      'The default HRMS organization is not provisioned. Run the approved default-tenant migration first.',
      null,
      'DEFAULT_TENANT_NOT_READY'
    );
  }
  return tenant;
}

async function ensureDefaultTenantForSetup(name = 'Default Organization') {
  let tenant = await Tenant.findOne({ isDefault: true });
  const slug = String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'default-organization';
  if (!tenant) {
    tenant = await Tenant.create({ name, slug, type: 'CORPORATE', status: 'ACTIVE', products: ['HRMS'], isDefault: true });
    return tenant;
  }

  // Setup/seed scripts must never silently reactivate a suspended or
  // incorrectly provisioned tenant. Re-running a seed may update its label,
  // but operational state and product entitlement remain administrator-owned.
  if (tenant.status !== 'ACTIVE' || tenant.type !== 'CORPORATE' || !tenant.products.includes('HRMS')) {
    throw new ApiError(
      409,
      'The default tenant is not an active corporate HRMS tenant. Resolve its provisioning state before running setup scripts.',
      null,
      'DEFAULT_TENANT_NOT_READY'
    );
  }
  if (name && tenant.name !== name) {
    tenant.name = name;
    await tenant.save();
  }
  return tenant;
}

async function resolveTenantId(req = {}) {
  if (req.tenantId) return req.tenantId;
  if (req.tenant?._id) return req.tenant._id;
  return (await getDefaultTenant())._id;
}

async function listActiveMemberships(userId) {
  const memberships = await TenantMembership.find({ user: userId, status: 'ACTIVE' })
    .populate({ path: 'tenant', select: 'name slug type status products isDefault' })
    .sort({ createdAt: 1 })
    .lean();

  return memberships.filter((membership) => (
    membership.tenant
    && membership.tenant.status === 'ACTIVE'
    && Array.isArray(membership.tenant.products)
    && membership.tenant.products.length > 0
  ));
}

async function loadMembershipEmployee(membership, tenantId) {
  if (!membership) return membership;
  const employeeId = membership.employee?._id || membership.employee;
  const facultyId = membership.faculty?._id || membership.faculty;
  const studentId = membership.student?._id || membership.student;
  const profiles = await runWithTenant(tenantId, async () => Promise.all([
    employeeId ? Employee.findOne({ _id: employeeId, tenantId }) : null,
    facultyId ? Faculty.findOne({ _id: facultyId, tenantId }) : null,
    studentId ? Student.findOne({ _id: studentId, tenantId }) : null,
  ]));
  const [employee, faculty, student] = profiles;
  if (membership.$__) {
    membership.$locals.employeeProfile = employee;
    membership.$locals.facultyProfile = faculty;
    membership.$locals.studentProfile = student;
  } else {
    membership.employeeProfile = employee;
    membership.facultyProfile = faculty;
    membership.studentProfile = student;
  }
  return membership;
}

async function ensureMembership({ user, tenant, role, employee = null, source = 'ADMIN', status = 'ACTIVE' }) {
  const userId = user?._id || user;
  const tenantId = tenant?._id || tenant;
  const employeeId = employee?._id || employee || null;
  if (!userId || !tenantId || !role || !TenantMembership.ROLES.includes(role)) {
    throw new ApiError(422, 'A user, tenant and valid organization role are required', null, 'MEMBERSHIP_INVALID');
  }

  // This helper is used by seed/setup paths. It is deliberately insert-only:
  // rerunning a setup script must not reactivate a suspended member, reset a
  // role, or clear the per-membership sessionVersion and revive old JWTs.
  let membership;
  try {
    membership = await TenantMembership.findOneAndUpdate(
      { user: userId, tenant: tenantId },
      {
        $setOnInsert: {
          role,
          employee: employeeId,
          status,
          source,
          sessionVersion: 0,
          joinedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true, timestamps: false }
    );
  } catch (err) {
    // A concurrent insert can win the unique (user, tenant) index. Read the
    // winner and apply the same consistency checks below.
    if (err.code !== 11000) throw err;
    membership = await TenantMembership.findOne({ user: userId, tenant: tenantId });
  }
  if (!membership) throw new ApiError(500, 'Unable to ensure organization membership', null, 'MEMBERSHIP_CREATE_FAILED');
  if (membership.role !== role || String(membership.employee || '') !== String(employeeId || '')) {
    throw new ApiError(
      409,
      'An existing organization membership differs from the requested seed configuration. It was left unchanged.',
      null,
      'MEMBERSHIP_CONFIGURATION_MISMATCH'
    );
  }
  return membership;
}

async function createMembership({ user, tenant, role, employee = null, source = 'ADMIN', status = 'ACTIVE', session = null }) {
  const doc = {
    user: user?._id || user,
    tenant: tenant?._id || tenant,
    role,
    employee: employee?._id || employee || null,
    source,
    status,
    sessionVersion: 0,
  };
  if (session) {
    const [membership] = await TenantMembership.create([doc], { session });
    return membership;
  }
  return TenantMembership.create(doc);
}

async function countActiveAdmins(tenantId, { excludingUserId = null } = {}) {
  const memberships = await TenantMembership.find({
    tenant: tenantId,
    status: 'ACTIVE',
    role: { $in: ACTIVE_ADMIN_ROLES },
    ...(excludingUserId ? { user: { $ne: excludingUserId } } : {}),
  }).select('user').lean();
  if (!memberships.length) return 0;
  const userIds = memberships.map((item) => item.user);
  return User.countDocuments({ _id: { $in: userIds }, isActive: true });
}

async function assertAnotherActiveAdminExists(tenantId, membership) {
  if (membership.status !== 'ACTIVE' || !ACTIVE_ADMIN_ROLES.includes(membership.role)) return;
  const remaining = await countActiveAdmins(tenantId, { excludingUserId: membership.user });
  if (remaining < 1) {
    throw new ApiError(
      409,
      'This action would remove the last active organization administrator. Assign another HR Admin or Super Admin first.',
      null,
      'LAST_TENANT_ADMIN'
    );
  }
}

async function setMembershipStatus({ userId, tenantId, status, reason = 'admin' }) {
  if (!TenantMembership.STATUSES.includes(status)) {
    throw new ApiError(422, 'Invalid membership status', null, 'MEMBERSHIP_STATUS_INVALID');
  }

  return withTenantLock(tenantId, async () => {
    const membership = await TenantMembership.findOne({ user: userId, tenant: tenantId });
    if (!membership) {
      throw new ApiError(404, 'Organization membership not found', null, 'MEMBERSHIP_NOT_FOUND');
    }
    if (membership.status === status) return membership;

    if (status !== 'ACTIVE') await assertAnotherActiveAdminExists(tenantId, membership);

    membership.status = status;
    membership.sessionVersion = (membership.sessionVersion || 0) + 1;
    await membership.save();

    // Revoke only this user's sessions in this tenant. The version bump also
    // kills access tokens immediately and remains effective after reactivation.
    await RefreshToken.updateMany(
      { user: userId, tenant: tenantId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: `membership_${status.toLowerCase()}_${reason}` } }
    );

    logger.info('Tenant membership status changed', {
      userId: String(userId),
      tenantId: String(tenantId),
      status,
      sessionVersion: membership.sessionVersion,
    });
    return membership;
  });
}

async function revokeTenantSessions(userId, tenantId, reason = 'tenant_logout') {
  // Atomic increment avoids lost updates if two devices request tenant-wide
  // sign-out at nearly the same time. The version bump also invalidates all
  // outstanding access tokens for this tenant, not just refresh cookies.
  const membership = await TenantMembership.findOneAndUpdate(
    { user: userId, tenant: tenantId, status: 'ACTIVE' },
    { $inc: { sessionVersion: 1 } },
    { new: true }
  );
  if (!membership) throw new ApiError(404, 'Active organization membership not found', null, 'MEMBERSHIP_NOT_FOUND');
  const result = await RefreshToken.updateMany(
    { user: userId, tenant: tenantId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
  return result.modifiedCount;
}

module.exports = {
  ACTIVE_ADMIN_ROLES,
  getDefaultTenant,
  ensureDefaultTenantForSetup,
  resolveTenantId,
  listActiveMemberships,
  loadMembershipEmployee,
  ensureMembership,
  createMembership,
  countActiveAdmins,
  withTenantLock,
  setMembershipStatus,
  revokeTenantSessions,
};
