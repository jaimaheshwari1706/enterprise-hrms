const mongoose = require('mongoose');

// TenantMembership answers "which organizations is this login a member of,
// and in what capacity?". `User` stays the global login identity (one email,
// one password); everything organization-specific hangs off the membership.
//
// Membership roles are scoped to one tenant. SUPER_ADMIN is an
// ORGANIZATION-level role: it grants nothing outside the tenant it is held in.
// Platform administration lives separately in OrgBuilder.

const MEMBERSHIP_ROLES = [
  'SUPER_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE',
  'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'CLASS_TEACHER',
  'ATTENDANCE_OPERATOR', 'STUDENT', 'PARENT',
];
const MEMBERSHIP_STATUSES = ['ACTIVE', 'SUSPENDED', 'REMOVED'];
// How the membership came to exist — kept for audit and so a migration can
// be rolled back precisely (delete only source: 'MIGRATION').
const MEMBERSHIP_SOURCES = ['MIGRATION', 'INVITATION', 'ADMIN'];

const tenantMembershipSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    tenant: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true },
    // No default on purpose: a role must always be stated explicitly, so a
    // code path that forgets to set one fails validation instead of
    // silently granting EMPLOYEE (or worse) access.
    role: { type: String, enum: MEMBERSHIP_ROLES, required: true },
    // The user's HR profile *in this tenant*. A person can be an employee
    // of one organization and a plain admin of another.
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', default: null },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'ACTIVE' },
    // Per-tenant session invalidation. Bumped whenever this membership is
    // suspended/removed/reactivated; access tokens carry the version as `mv`.
    sessionVersion: { type: Number, min: 0, default: 0 },
    source: { type: String, enum: MEMBERSHIP_SOURCES, required: true },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// One membership per (user, tenant). Also serves "all memberships of a user".
tenantMembershipSchema.index({ user: 1, tenant: 1 }, { unique: true, name: 'membership_user_tenant_unique' });
// Member lists and role counts inside a tenant.
tenantMembershipSchema.index({ tenant: 1, role: 1, status: 1 }, { name: 'membership_tenant_role_status' });
// An employee profile can be linked to at most one login per tenant.
tenantMembershipSchema.index(
  { tenant: 1, employee: 1 },
  { unique: true, partialFilterExpression: { employee: { $type: 'objectId' } }, name: 'membership_tenant_employee_unique' }
);
tenantMembershipSchema.index(
  { tenant: 1, faculty: 1 },
  { unique: true, partialFilterExpression: { faculty: { $type: 'objectId' } }, name: 'membership_tenant_faculty_unique' }
);
tenantMembershipSchema.index(
  { tenant: 1, student: 1 },
  { unique: true, partialFilterExpression: { student: { $type: 'objectId' } }, name: 'membership_tenant_student_unique' }
);

tenantMembershipSchema.statics.ROLES = MEMBERSHIP_ROLES;
tenantMembershipSchema.statics.STATUSES = MEMBERSHIP_STATUSES;
tenantMembershipSchema.statics.SOURCES = MEMBERSHIP_SOURCES;

module.exports = mongoose.model('TenantMembership', tenantMembershipSchema);
