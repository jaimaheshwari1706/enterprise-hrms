const mongoose = require('mongoose');
const { Tenant, TenantMembership, Employee, Faculty, Student } = require('../models');
const { revokeFamily } = require('../services/sessionService');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const { runWithTenant } = require('../utils/tenantScope');

const tenantContext = asyncHandler(async (req, res, next) => {
  if (!req.user || !req.auth) {
    throw new ApiError(401, 'Authentication required', null, 'AUTH_REQUIRED');
  }

  const { tid, mv, sid } = req.auth;
  if (!tid || !mongoose.Types.ObjectId.isValid(tid) || !sid) {
    throw new ApiError(401, 'Your session needs to be refreshed. Please retry.', null, 'TENANT_CONTEXT_REQUIRED');
  }

  const membership = await TenantMembership.findOne({ user: req.user._id, tenant: tid });
  if (!membership || membership.status !== 'ACTIVE') {
    if (sid) await revokeFamily(sid, 'membership');
    throw new ApiError(401, 'Your access to this organization has been revoked.', null, 'TENANT_ACCESS_REVOKED');
  }

  if (Number(membership.sessionVersion || 0) !== Number(mv || 0)) {
    if (sid) await revokeFamily(sid, 'membership_version');
    throw new ApiError(401, 'Your organization session is no longer valid.', null, 'TENANT_ACCESS_REVOKED');
  }

  const tenant = await Tenant.findById(membership.tenant);
  if (!tenant) {
    if (sid) await revokeFamily(sid, 'tenant_missing');
    throw new ApiError(401, 'This organization is no longer available.', null, 'TENANT_SUSPENDED');
  }
  if (tenant.status === 'SUSPENDED') {
    if (sid) await revokeFamily(sid, 'tenant_suspended');
    throw new ApiError(401, 'This organization has been suspended.', null, 'TENANT_SUSPENDED');
  }
  if (tenant.status === 'EXPIRED') {
    if (sid) await revokeFamily(sid, 'tenant_expired');
    throw new ApiError(401, 'This organization has expired.', null, 'TENANT_EXPIRED');
  }
  if (tenant.status !== 'ACTIVE' || !Array.isArray(tenant.products) || tenant.products.length === 0) {
    throw new ApiError(403, 'This organization has no active product access.', null, 'TENANT_UNAVAILABLE');
  }

  req.tenant = tenant;
  req.tenantId = tenant._id;
  req.membership = membership;
  req.role = membership.role;
  // The Employee query includes tenantId explicitly because this lookup occurs
  // before the request's AsyncLocalStorage scope is entered. Never populate an
  // employee reference globally from a membership record.
  return runWithTenant(tenant._id, async () => {
    const [employee, faculty, student] = await Promise.all([
      membership.employee ? Employee.findOne({ _id: membership.employee, tenantId: tenant._id }) : null,
      membership.faculty ? Faculty.findOne({ _id: membership.faculty, tenantId: tenant._id }) : null,
      membership.student ? Student.findOne({ _id: membership.student, tenantId: tenant._id }) : null,
    ]);
    for (const [profileType, profileId, profile] of [
      ['employee', membership.employee, employee],
      ['faculty', membership.faculty, faculty],
      ['student', membership.student, student],
    ]) {
      if (profileId && !profile) {
        logger.error(`Tenant membership references a missing or foreign ${profileType} profile`, {
          userId: req.user._id.toString(), tenantId: tenant._id.toString(),
          profileId: String(profileId), requestId: req.id,
        });
      }
    }
    req.employee = employee;
    req.faculty = faculty;
    req.student = student;
    membership.$locals.employeeProfile = employee;
    membership.$locals.facultyProfile = faculty;
    membership.$locals.studentProfile = student;
    return next();
  });
});

module.exports = tenantContext;
