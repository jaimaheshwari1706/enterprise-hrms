const { verifyAccessToken } = require('../utils/tokens');
const { User } = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const tenantContext = require('./tenantContext');

// Authentication identity is global; organization access is added by the
// tenantContext middleware. This split is used only for explicitly user-global
// auth endpoints (sessions, tenant list, logout-all).
const authenticateUser = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication required', null, 'AUTH_REQUIRED');

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    const expired = err?.name === 'TokenExpiredError';
    throw new ApiError(401, expired ? 'Access token has expired' : 'Invalid access token', null, expired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    throw new ApiError(401, 'Account not found or deactivated', null, 'ACCOUNT_INACTIVE');
  }
  if ((payload.ver || 0) !== (user.tokenVersion || 0)) {
    throw new ApiError(401, 'This session has been signed out', null, 'SESSION_REVOKED');
  }

  req.user = user;
  req.auth = payload;
  return next();
});

const authenticate = (req, res, next) => authenticateUser(req, res, (err) => {
  if (err) return next(err);
  return tenantContext(req, res, next);
});

module.exports = authenticate;
module.exports.authenticateUser = authenticateUser;
module.exports.tenantContext = tenantContext;
