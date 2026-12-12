const { GuardianStudentLink, TenantMembership } = require('../models');
const { notify } = require('./notificationService');

// Notify the linked student login and all active linked parent logins. The
// helper is called only from an authenticated tenant context or a worker
// that has already entered the tenant scope.
async function notifyStudentAndGuardians({
  tenantId, studentId, title, message, type = 'EDUCATION', link = '', dedupeKey,
}) {
  if (!studentId || !dedupeKey) return [];
  const [linkedParents, studentUsers] = await Promise.all([
    GuardianStudentLink.find({ student: studentId, status: 'ACTIVE' }).distinct('parentUser'),
    TenantMembership.find({
      tenant: tenantId,
      student: studentId,
      role: 'STUDENT',
      status: 'ACTIVE',
    }).distinct('user'),
  ]);
  const parentUsers = linkedParents.length
    ? await TenantMembership.find({ tenant: tenantId, user: { $in: linkedParents }, role: 'PARENT', status: 'ACTIVE' }).distinct('user')
    : [];
  const recipients = [...new Set([...parentUsers, ...studentUsers].map(String))];
  return Promise.all(recipients.map((user) => notify({
    user,
    title,
    message,
    type,
    link,
    dedupeKey,
  })));
}

module.exports = { notifyStudentAndGuardians };
