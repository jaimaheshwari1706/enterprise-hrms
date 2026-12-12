const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const env = require('../config/env');

// The organization role claim is informational for existing clients only.
// Server authorization always reads the current TenantMembership from MongoDB.
function generateAccessToken(user, { tenantId = null, membership = null, sessionId = null } = {}) {
  const payload = { sub: user._id.toString(), role: membership?.role || user.role, ver: user.tokenVersion || 0 };
  if (tenantId || membership) {
    payload.tid = String(tenantId || membership.tenant);
    payload.mv = Number(membership?.sessionVersion || 0);
    payload.sid = sessionId;
  }
  return jwt.sign(payload, env.jwt.accessSecret, { expiresIn: env.jwt.accessExpiry });
}

// Refresh JWT is deliberately tenant-agnostic. Its hashed database row is
// the authoritative tenant binding, so copying or editing JWT claims cannot
// move a browser session into another organization.
function generateRefreshToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), jti: crypto.randomBytes(16).toString('hex') },
    env.jwt.refreshSecret,
    { expiresIn: env.jwt.refreshExpiry }
  );
}

function selectionSecret() {
  return crypto.createHmac('sha256', env.jwt.accessSecret).update('hrms:tenant-selection:v1').digest('hex');
}

function generateTenantSelectionToken(user, jti) {
  return jwt.sign(
    { sub: user._id.toString(), jti, ver: user.tokenVersion || 0, aud: 'tenant-selection' },
    selectionSecret(),
    { expiresIn: env.auth.tenantSelectionTtlSeconds }
  );
}

function verifyTenantSelectionToken(token) {
  return jwt.verify(token, selectionSecret(), { audience: 'tenant-selection' });
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.accessSecret);
}

function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwt.refreshSecret);
}

function getTokenExpiry(token) {
  const decoded = jwt.decode(token);
  return decoded?.exp ? new Date(decoded.exp * 1000) : null;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateTenantSelectionToken,
  verifyTenantSelectionToken,
  verifyAccessToken,
  verifyRefreshToken,
  getTokenExpiry,
  hashToken,
};
