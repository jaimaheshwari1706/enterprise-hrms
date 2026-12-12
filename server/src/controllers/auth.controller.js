const crypto = require('crypto');
const mongoose = require('mongoose');
const { User, RefreshToken, TenantMembership, Tenant, Employee } = require('../models');
const { hashPassword, comparePassword } = require('../utils/password');
const { verifyRefreshToken, hashToken } = require('../utils/tokens');
const { REFRESH_COOKIE_NAME } = require('../utils/cookies');
const {
  issueSession,
  clearSessionCookie,
  consumeRefreshToken,
  revokeFamily,
  revokeAllSessions,
  handleTokenReuse,
  listSessions,
} = require('../services/sessionService');
const { listActiveMemberships, loadMembershipEmployee, getDefaultTenant, createMembership } = require('../services/membershipService');
const { issueTenantSelection, consumeTenantSelection, markSelectionFamily } = require('../services/tenantSelectionService');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const { sendPasswordResetEmail } = require('../services/emailService');
const logger = require('../utils/logger');
const env = require('../config/env');

const DUMMY_HASH = '$2b$10$lmsKCPDeXBWEOGT9jcD6JeDY3u0mUfdsARgAVEZYeWQo.CucSg566';

function tenantSummary(tenant) {
  return tenant ? { id: tenant._id, name: tenant.name, slug: tenant.slug, type: tenant.type } : null;
}

function serializeUser(user, membership, tenant = membership?.tenant) {
  return {
    id: user._id,
    email: user.email,
    // Compatibility property for the existing React RBAC/navigation layer.
    // Backend authorization never reads this value; it uses req.role.
    role: membership?.role || null,
    employee: membership?.employeeProfile || membership?.$locals?.employeeProfile || (membership?.populated?.('employee') ? membership.employee : null) || null,
    faculty: membership?.facultyProfile || membership?.$locals?.facultyProfile || null,
    student: membership?.studentProfile || membership?.$locals?.studentProfile || null,
    tenant: tenantSummary(tenant),
  };
}

function minutesLeft(until) {
  return Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
}

function activeMembershipResponse(membership) {
  return {
    id: membership.tenant._id,
    name: membership.tenant.name,
    slug: membership.tenant.slug,
    type: membership.tenant.type,
    role: membership.role,
  };
}

async function resolveSelectedMembership(user, memberships) {
  if (memberships.length === 1) return memberships[0];
  if (user.lastTenant) {
    const previous = memberships.find((item) => String(item.tenant._id) === String(user.lastTenant));
    if (previous) return previous;
  }
  return null;
}

async function validateSwitchTarget(userId, tenantId) {
  // A target-tenant denial must not invalidate the user's CURRENT session.
  // Use 403 here; 401 is reserved for a broken current session/context.
  const membership = await TenantMembership.findOne({ user: userId, tenant: tenantId, status: 'ACTIVE' });
  if (!membership) throw new ApiError(403, 'You do not have an active membership in this organization.', null, 'TENANT_MEMBERSHIP_REQUIRED');
  const tenant = await Tenant.findById(tenantId);
  if (!tenant || tenant.status !== 'ACTIVE' || !Array.isArray(tenant.products) || tenant.products.length === 0) {
    throw new ApiError(403, 'This organization is not currently available.', null, 'TENANT_UNAVAILABLE');
  }
  await loadMembershipEmployee(membership, tenant._id);
  return { membership, tenant };
}

// POST /api/auth/login
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash +failedLoginAttempts +lockUntil');

  if (!user || !user.isActive) {
    await comparePassword(password, DUMMY_HASH);
    logger.warn('Login failed: unknown or inactive account', { email, ip: req.ip, requestId: req.id });
    throw new ApiError(401, 'Invalid email or password');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    logger.warn('Login blocked: account locked', { userId: user._id.toString(), ip: req.ip, requestId: req.id });
    throw new ApiError(429, `Too many failed login attempts. Please try again in ${minutesLeft(user.lockUntil)} minute(s).`, null, 'ACCOUNT_LOCKED');
  }

  const passwordMatches = await comparePassword(password, user.passwordHash);
  if (!passwordMatches) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    const update = { failedLoginAttempts: attempts };
    if (attempts >= env.auth.maxFailedLogins) {
      update.lockUntil = new Date(Date.now() + env.auth.lockoutMinutes * 60 * 1000);
      update.failedLoginAttempts = 0;
    }
    await User.updateOne({ _id: user._id }, update);
    logger.warn('Login failed: wrong password', { userId: user._id.toString(), ip: req.ip, attempts, locked: Boolean(update.lockUntil), requestId: req.id });
    throw new ApiError(401, 'Invalid email or password');
  }

  // Password was valid. Reset lockout state even when no organization is
  // currently available; that condition is not a failed password attempt.
  user.lastLoginAt = new Date();
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  const memberships = await listActiveMemberships(user._id);
  if (!memberships.length) {
    logger.warn('Valid credentials but no active organization membership', {
      userId: user._id.toString(), ip: req.ip, requestId: req.id,
    });
    await logAction({
      user,
      action: 'LOGIN_NO_ACTIVE_ORGANIZATION',
      entityType: 'User',
      entityId: user._id,
      description: 'Login blocked because no active organization membership was available',
      ip: req.ip,
    });
    throw new ApiError(403, 'No active organization is available for this account. Contact your administrator.', null, 'NO_ACTIVE_ORGANIZATION');
  }

  let membership = await resolveSelectedMembership(user, memberships);
  if (!membership) {
    const selection = await issueTenantSelection(user, memberships, req);
    await logAction({ user, action: 'TENANT_SELECTION_REQUIRED', entityType: 'User', entityId: user._id, description: 'User authenticated and was asked to select an organization', ip: req.ip });
    return ok(res, { message: 'Select an organization to continue', data: selection });
  }

  const tenant = membership.tenant;
  await loadMembershipEmployee(membership, tenant._id);
  user.lastTenant = tenant._id;
  await user.save();
  const { accessToken } = await issueSession(res, user, req, { tenant, membership });

  await logAction({
    user,
    tenantId: tenant._id,
    action: 'LOGIN',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} logged in to ${tenant.name}`,
    ip: req.ip,
  });

  return ok(res, {
    message: 'Login successful',
    data: { user: serializeUser(user, membership, tenant), accessToken },
  });
});

// POST /api/auth/select-tenant — a short-lived, one-time challenge created
// only after the user's password has already been verified.
const selectTenant = asyncHandler(async (req, res) => {
  const { selectionToken, tenantId } = req.body;
  if (!mongoose.Types.ObjectId.isValid(tenantId)) {
    throw new ApiError(400, 'Invalid organization selection', null, 'TENANT_SELECTION_INVALID');
  }

  const selected = await consumeTenantSelection(selectionToken, tenantId, req);
  const membership = selected.membership;
  await loadMembershipEmployee(membership, selected.tenant._id);
  selected.user.lastTenant = selected.tenant._id;
  await selected.user.save();

  const { accessToken, family } = await issueSession(res, selected.user, req, {
    tenant: selected.tenant,
    membership,
  });
  await markSelectionFamily(selected.selection._id, family);
  await logAction({
    user: selected.user,
    tenantId: selected.tenant._id,
    action: 'SELECT_TENANT',
    entityType: 'Tenant',
    entityId: selected.tenant._id,
    description: `Selected organization ${selected.tenant.name}`,
    ip: req.ip,
  });

  return ok(res, {
    message: 'Organization selected successfully',
    data: { user: serializeUser(selected.user, membership, selected.tenant), accessToken },
  });
});

// GET /api/auth/tenants — user-global so the organization switcher can list
// memberships even if the current tenant has just been suspended.
const tenants = asyncHandler(async (req, res) => {
  const memberships = await listActiveMemberships(req.user._id);
  return ok(res, {
    message: 'Available organizations',
    data: memberships.map(activeMembershipResponse),
  });
});

// POST /api/auth/switch-tenant. The refresh cookie and access JWT must refer
// to the same user AND the same session family. Request tenantId is only a
// candidate; membership is re-read and verified server-side.
const switchTenant = asyncHandler(async (req, res) => {
  const targetTenantId = req.body.tenantId;
  if (!mongoose.Types.ObjectId.isValid(targetTenantId)) throw new ApiError(400, 'Invalid organization selection', null, 'TENANT_SELECTION_INVALID');
  if (!req.auth?.tid || !req.auth?.sid || !mongoose.Types.ObjectId.isValid(req.auth.tid)) {
    throw new ApiError(401, 'Please refresh your session before switching organizations.', null, 'TENANT_CONTEXT_REQUIRED');
  }

  // This route deliberately uses authenticateUser (not tenantContext): a
  // user must be able to leave an organization that has just been suspended
  // or expired. We still validate the source membership and its version so a
  // removed/suspended membership or stale access token cannot switch tenants.
  const sourceMembership = await TenantMembership.findOne({ user: req.user._id, tenant: req.auth.tid });
  if (!sourceMembership || sourceMembership.status !== 'ACTIVE') {
    await revokeFamily(req.auth.sid, 'source_membership_revoked');
    throw new ApiError(401, 'Your access to the current organization has been revoked.', null, 'TENANT_ACCESS_REVOKED');
  }
  if (Number(sourceMembership.sessionVersion || 0) !== Number(req.auth.mv || 0)) {
    await revokeFamily(req.auth.sid, 'source_membership_version');
    throw new ApiError(401, 'Your current organization session is no longer valid.', null, 'TENANT_ACCESS_REVOKED');
  }

  const { membership: targetMembership, tenant: targetTenant } = await validateSwitchTarget(req.user._id, targetTenantId);
  if (String(targetTenantId) === String(req.auth.tid)) {
    await loadMembershipEmployee(targetMembership, targetTenant._id);
    return ok(res, { message: 'This organization is already active', data: { user: serializeUser(req.user, targetMembership, targetTenant) } });
  }

  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawRefreshToken) throw new ApiError(401, 'The current session cookie is required to switch organizations.', null, 'NO_REFRESH_TOKEN');

  let refreshPayload;
  try {
    refreshPayload = verifyRefreshToken(rawRefreshToken);
  } catch {
    clearSessionCookie(res);
    throw new ApiError(401, 'The current session has expired. Please sign in again.', null, 'REFRESH_INVALID');
  }
  if (String(refreshPayload.sub) !== String(req.user._id)) {
    clearSessionCookie(res);
    throw new ApiError(401, 'Session credentials do not match.', null, 'SESSION_MISMATCH');
  }

  const refreshHash = hashToken(rawRefreshToken);
  // Check the cookie's stored family and tenant BEFORE consuming it. Without
  // this preflight, a stale tab could present another valid session's cookie
  // and the mismatch branch would accidentally revoke that other session.
  const presentedRow = await RefreshToken.findOne({ tokenHash: refreshHash, user: req.user._id }).lean();
  if (!presentedRow
      || String(presentedRow.family) !== String(req.auth.sid)
      || String(presentedRow.tenant || '') !== String(req.auth.tid)
      || Number(presentedRow.membershipVersion || 0) !== Number(req.auth.mv || 0)) {
    throw new ApiError(409, 'The access token and refresh cookie belong to different sessions. Reload the page and sign in again if the problem continues.', null, 'SESSION_MISMATCH');
  }

  const result = await consumeRefreshToken(refreshHash, req.user._id);
  if (result.status !== 'ok' && result.status !== 'retry') {
    if (result.status === 'reuse') await handleTokenReuse(result.stored, req);
    clearSessionCookie(res);
    throw new ApiError(401, 'The current session is no longer valid. Please sign in again.', null, result.status === 'reuse' ? 'REFRESH_REUSE' : 'REFRESH_REVOKED');
  }

  // The grace path returns the current replacement row; it must still carry
  // the same family/tenant binding as the access token. Never revoke a family
  // here: a mismatch after preflight is a conflict, not proof of theft.
  if (String(result.stored.family) !== String(req.auth.sid)
      || String(result.stored.tenant || '') !== String(req.auth.tid)
      || Number(result.stored.membershipVersion || 0) !== Number(req.auth.mv || 0)) {
    throw new ApiError(409, 'The session changed while switching organizations. Please retry.', null, 'SESSION_MISMATCH');
  }

  await loadMembershipEmployee(targetMembership, targetTenant._id);
  req.user.lastTenant = targetTenant._id;
  await req.user.save();
  const { accessToken } = await issueSession(res, req.user, req, {
    family: result.stored.family,
    replaces: result.stored._id,
    tenant: targetTenant,
    membership: targetMembership,
  });

  await logAction({
    user: req.user,
    tenantId: targetTenant._id,
    action: 'SWITCH_TENANT',
    entityType: 'Tenant',
    entityId: targetTenant._id,
    description: `Switched organization to ${targetTenant.name}`,
    ip: req.ip,
  });

  return ok(res, { message: 'Organization switched successfully', data: { accessToken, user: serializeUser(req.user, targetMembership, targetTenant) } });
});

// Public registration is disabled by default; all accounts are provisioned
// by an organization administrator or OrgBuilder invitation.
const register = asyncHandler(async (req, res) => {
  if (!env.allowPublicRegistration) {
    throw new ApiError(403, 'Public registration is disabled. Ask your organization administrator for an invitation.', null, 'REGISTRATION_DISABLED');
  }
  const { fullName, email, password } = req.body;
  const existing = await User.findOne({ email });
  if (existing) throw new ApiError(409, 'An account with this email already exists');
  const passwordHash = await hashPassword(password);
  const tenant = await getDefaultTenant();
  const user = await User.create({ email, passwordHash, role: 'EMPLOYEE', isActive: true });
  let membership;
  try {
    membership = await createMembership({ user: user._id, tenant: tenant._id, role: 'EMPLOYEE', source: 'ADMIN' });
  } catch (err) {
    await User.deleteOne({ _id: user._id }).catch(() => {});
    throw err;
  }
  user.lastTenant = tenant._id;
  await user.save();
  const { accessToken } = await issueSession(res, user, req, { tenant, membership });
  await logAction({ user, action: 'REGISTER', entityType: 'User', entityId: user._id, description: `${fullName} (${email}) registered a new account`, ip: req.ip });
  logger.info('New user registered', { userId: user._id.toString(), email, ip: req.ip, requestId: req.id });
  return ok(res, { message: 'Account created successfully', data: { user: serializeUser(user, membership, tenant), accessToken }, statusCode: 201 });
});

// POST /api/auth/refresh-token — the refresh row, not the JWT, carries the
// tenant binding. Legacy null-tenant rows bind only when exactly one active
// membership exists (the platform is still SINGLE_TENANT_MODE).
const refreshTokenHandler = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!token) throw new ApiError(401, 'No refresh token provided', null, 'NO_REFRESH_TOKEN');

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch (err) {
    clearSessionCookie(res);
    const expired = err?.name === 'TokenExpiredError';
    throw new ApiError(401, expired ? 'Your session has expired, please log in again' : 'Invalid refresh token', null, expired ? 'REFRESH_EXPIRED' : 'REFRESH_INVALID');
  }

  const result = await consumeRefreshToken(hashToken(token), payload.sub);
  if (result.status === 'retry') logger.info('Refresh token retried within the rotation grace window', { userId: payload.sub, ip: req.ip, requestId: req.id });
  if (result.status !== 'ok' && result.status !== 'retry') {
    clearSessionCookie(res);
    if (result.status === 'reuse') {
      await handleTokenReuse(result.stored, req);
      await logAction({ user: result.stored.user, action: 'REFRESH_TOKEN_REUSE', entityType: 'User', entityId: result.stored.user, description: 'A previously used refresh token was presented again; every session in its family was revoked', ip: req.ip });
      throw new ApiError(401, 'This session is no longer valid, please log in again', null, 'REFRESH_REUSE');
    }
    if (result.status === 'expired') throw new ApiError(401, 'Your session has expired, please log in again', null, 'REFRESH_EXPIRED');
    throw new ApiError(401, 'Refresh token is no longer valid, please log in again', null, 'REFRESH_REVOKED');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    clearSessionCookie(res);
    await revokeFamily(result.stored.family, 'account_inactive');
    throw new ApiError(401, 'Account not found or deactivated', null, 'ACCOUNT_INACTIVE');
  }

  let tenantId = result.stored.tenant;
  let membership = null;
  let tenant = null;
  if (tenantId) {
    membership = await TenantMembership.findOne({ user: user._id, tenant: tenantId, status: 'ACTIVE' });
    if (membership) await loadMembershipEmployee(membership, tenantId);
    tenant = await Tenant.findById(tenantId);
    if (!membership || Number(membership.sessionVersion || 0) !== Number(result.stored.membershipVersion || 0)) {
      await revokeFamily(result.stored.family, 'membership');
      clearSessionCookie(res);
      throw new ApiError(401, 'Your access to this organization has been revoked.', null, 'TENANT_ACCESS_REVOKED');
    }
  } else {
    const active = await listActiveMemberships(user._id);
    if (active.length !== 1) {
      await revokeFamily(result.stored.family, 'tenant_selection_required');
      clearSessionCookie(res);
      throw new ApiError(401, 'Please sign in again and select an organization.', null, 'TENANT_CONTEXT_REQUIRED');
    }
    membership = active[0];
    tenant = membership.tenant;
    await loadMembershipEmployee(membership, tenant._id);
    tenantId = tenant._id;
    await RefreshToken.updateOne({ _id: result.stored._id }, { $set: { tenant: tenantId, membershipVersion: Number(membership.sessionVersion || 0) } });
  }

  if (!tenant || tenant.status !== 'ACTIVE' || !Array.isArray(tenant.products) || tenant.products.length === 0) {
    await revokeFamily(result.stored.family, tenant?.status === 'EXPIRED' ? 'tenant_expired' : 'tenant_suspended');
    clearSessionCookie(res);
    throw new ApiError(401, 'This organization is not currently available.', null, tenant?.status === 'EXPIRED' ? 'TENANT_EXPIRED' : 'TENANT_SUSPENDED');
  }

  user.lastTenant = tenant._id;
  await user.save();
  const { accessToken } = await issueSession(res, user, req, {
    family: result.stored.family,
    replaces: result.stored._id,
    tenant,
    membership,
  });
  return ok(res, { message: 'Token refreshed', data: { accessToken, user: serializeUser(user, membership, tenant) } });
});

const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (token) {
    const stored = await RefreshToken.findOne({ tokenHash: hashToken(token) }).select('family').lean();
    if (stored) await revokeFamily(stored.family, 'logout');
  }
  clearSessionCookie(res);
  return ok(res, { message: 'Logged out successfully' });
});

const logoutAll = asyncHandler(async (req, res) => {
  const scope = req.query.scope || 'all';
  let revoked = 0;
  if (scope === 'tenant') {
    if (!req.auth?.tid) throw new ApiError(401, 'Tenant context is required', null, 'TENANT_CONTEXT_REQUIRED');
    const { revokeTenantSessions } = require('../services/membershipService');
    revoked = await revokeTenantSessions(req.user._id, req.auth.tid, 'tenant_logout_all');
  } else if (scope === 'all') {
    revoked = await revokeAllSessions(req.user, { reason: 'logout_all' });
  } else {
    throw new ApiError(400, 'Invalid logout scope. Use all or tenant.', null, 'LOGOUT_SCOPE_INVALID');
  }
  clearSessionCookie(res);
  await logAction({ user: req.user, action: scope === 'tenant' ? 'LOGOUT_TENANT' : 'LOGOUT_ALL', entityType: 'User', entityId: req.user._id, description: `${req.user.email} signed out of ${scope === 'tenant' ? 'this organization' : 'all organizations'} (${revoked} revoked)`, ip: req.ip });
  return ok(res, { message: scope === 'tenant' ? 'Signed out of this organization' : 'Signed out of all sessions', data: { revoked, scope } });
});

const sessions = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  const data = await listSessions(req.user._id, token ? hashToken(token) : null);
  return ok(res, { message: 'Active sessions', data });
});

const revokeSession = asyncHandler(async (req, res) => {
  const owned = await RefreshToken.exists({ family: req.params.id, user: req.user._id });
  if (!owned) throw new ApiError(404, 'Session not found');
  const revoked = await revokeFamily(req.params.id, 'admin');
  await logAction({ user: req.user, action: 'REVOKE_SESSION', entityType: 'User', entityId: req.user._id, description: `${req.user.email} revoked a session`, ip: req.ip });
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  const current = token ? await RefreshToken.exists({ tokenHash: hashToken(token), family: req.params.id }) : null;
  if (current) clearSessionCookie(res);
  return ok(res, { message: 'Session revoked', data: { revoked, current: Boolean(current) } });
});

const me = asyncHandler(async (req, res) => ok(res, {
  message: 'Current user',
  data: { user: serializeUser(req.user, req.membership, req.tenant), tenant: tenantSummary(req.tenant) },
}));

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, isActive: true });
  if (user) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    await User.updateOne({ _id: user._id }, { passwordResetToken: hashToken(rawToken), passwordResetExpires: new Date(Date.now() + 60 * 60 * 1000) });
    const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
    try {
      await sendPasswordResetEmail(user.email, resetUrl);
    } catch (err) {
      logger.error('Password reset email failed to send', { userId: user._id.toString(), error: err, requestId: req.id });
    }
    logger.info('Password reset requested', { userId: user._id.toString(), ip: req.ip, requestId: req.id });
  }
  return ok(res, { message: 'If an account with that email exists, a password reset link has been sent.' });
});

const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = hashToken(token);
  const user = await User.findOne({ passwordResetToken: tokenHash, passwordResetExpires: { $gt: new Date() } }).select('+passwordResetToken +passwordResetExpires');
  if (!user) throw new ApiError(400, 'Reset link is invalid or has expired', null, 'RESET_TOKEN_INVALID');
  user.passwordHash = await hashPassword(password);
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();
  await revokeAllSessions(user._id, { reason: 'password' });
  await logAction({ user, action: 'RESET_PASSWORD', entityType: 'User', entityId: user._id, description: `${user.email} reset their password`, ip: req.ip });
  return ok(res, { message: 'Password has been reset successfully. Please log in again.' });
});

module.exports = {
  login,
  selectTenant,
  tenants,
  switchTenant,
  register,
  googleAuth,
  googleCallback,
  microsoftAuth,
  faceAuth,
  refreshTokenHandler,
  logout,
  logoutAll,
  sessions,
  revokeSession,
  me,
  forgotPassword,
  resetPassword,
};
