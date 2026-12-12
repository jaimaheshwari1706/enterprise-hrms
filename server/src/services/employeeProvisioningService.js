const mongoose = require('mongoose');
const { Employee, User, TenantMembership } = require('../models');
const { createMembership } = require('./membershipService');
const { runWithTenant } = require('../utils/tenantScope');
const ApiError = require('../utils/ApiError');

function supportsTransactions() {
  const topology = mongoose.connection.getClient?.()?.topology?.description?.type;
  return ['ReplicaSetWithPrimary', 'ReplicaSetNoPrimary', 'Sharded'].includes(topology);
}

async function createUserOrReuse({ email, passwordHash, role, employeeId, session }) {
  const existing = await User.findOne({ email }).session(session || null);
  if (existing) {
    if (!existing.isActive) {
      throw new ApiError(409, 'This global login account is inactive. Reactivate the account before adding another organization membership.', null, 'ACCOUNT_INACTIVE');
    }
    return { user: existing, userCreated: false };
  }

  const [user] = await User.create([{
    email,
    passwordHash,
    role,
    employee: employeeId,
  }], session ? { session } : {});
  return { user, userCreated: true };
}

async function provisionEmployeeWithLogin({ employeeData, employeeId, passwordHash, role, tenantId }) {
  const normalizedRole = role || 'EMPLOYEE';
  if (!tenantId) throw new ApiError(400, 'Tenant context is required to create an employee', null, 'TENANT_CONTEXT_REQUIRED');

  return runWithTenant(tenantId, async () => {
    if (supportsTransactions()) {
      const session = await mongoose.startSession();
      let result;
      try {
        await session.withTransaction(async () => {
          const [employee] = await Employee.create([{ ...employeeData, employeeId }], { session });
          const { user, userCreated } = await createUserOrReuse({
            email: employee.email,
            passwordHash,
            role: normalizedRole,
            employeeId: employee._id,
            session,
          });
          const membership = await createMembership({
            user: user._id,
            tenant: tenantId,
            role: normalizedRole,
            employee: employee._id,
            source: 'ADMIN',
            session,
          });
          employee.user = user._id;
          await employee.save({ session });
          result = { employee, user, membership, userCreated, transactional: true };
        });
        return result;
      } finally {
        await session.endSession();
      }
    }

    // Standalone MongoDB fallback. Compensate only records created by this
    // attempt; never delete a pre-existing global User reused by another
    // tenant. A failed compensation is logged by the caller/error handler.
    let employee;
    let user;
    let membership;
    let userCreated = false;
    try {
      employee = await Employee.create({ ...employeeData, employeeId });
      const result = await createUserOrReuse({
        email: employee.email,
        passwordHash,
        role: normalizedRole,
        employeeId: employee._id,
        session: null,
      });
      user = result.user;
      userCreated = result.userCreated;
      membership = await createMembership({
        user: user._id,
        tenant: tenantId,
        role: normalizedRole,
        employee: employee._id,
        source: 'ADMIN',
      });
      employee.user = user._id;
      await employee.save();
      return { employee, user, membership, userCreated, transactional: false };
    } catch (err) {
      if (membership?._id) await TenantMembership.deleteOne({ _id: membership._id }).catch(() => {});
      if (userCreated && user?._id) await User.deleteOne({ _id: user._id }).catch(() => {});
      if (employee?._id) await Employee.deleteOne({ _id: employee._id }).catch(() => {});
      throw err;
    }
  });
}

module.exports = { provisionEmployeeWithLogin, supportsTransactions };
