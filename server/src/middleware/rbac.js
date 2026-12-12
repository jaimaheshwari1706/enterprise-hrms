const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

// Authorization is always based on the active, database-verified membership.
// Never fall back to the legacy global User.role or an informational JWT claim.
function requireRole(...allowedRoles) {
  return function checkRole(req, res, next) {
    if (!req.user) throw new ApiError(401, 'Authentication required');
    if (!req.membership || !req.role) {
      logger.error('RBAC middleware mounted without tenantContext', {
        userId: req.user._id?.toString(), method: req.method, path: req.originalUrl, requestId: req.id,
      });
      throw new ApiError(500, 'Authorization context is not configured for this route', null, 'TENANT_CONTEXT_MISSING');
    }
    if (!allowedRoles.includes(req.role)) {
      logger.warn('Authorization denied', {
        userId: req.user._id.toString(),
        tenantId: req.tenantId?.toString(),
        role: req.role,
        method: req.method,
        path: req.originalUrl,
        ip: req.ip,
        requestId: req.id,
      });
      throw new ApiError(403, 'You do not have permission to perform this action');
    }
    next();
  };
}

module.exports = requireRole;
