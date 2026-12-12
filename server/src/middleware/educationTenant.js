const ApiError = require('../utils/ApiError');

function requireEducationTenant(...allowedTypes) {
  const allowed = allowedTypes.length ? allowedTypes : ['SCHOOL', 'COLLEGE'];
  return function validateEducationTenant(req, res, next) {
    if (!req.tenant || !req.tenantId) {
      return next(new ApiError(500, 'Education routes require a verified tenant context', null, 'TENANT_CONTEXT_MISSING'));
    }
    if (!allowed.includes(req.tenant.type)) {
      return next(new ApiError(403, `This operation is only available to ${allowed.join(' or ').toLowerCase()} institutions.`, null, 'EDUCATION_TENANT_TYPE_MISMATCH'));
    }
    return next();
  };
}

module.exports = requireEducationTenant;
