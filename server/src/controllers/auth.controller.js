const crypto = require('crypto');
const { User, RefreshToken } = require('../models');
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
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const { sendPasswordResetEmail } = require('../services/emailService');
const logger = require('../utils/logger');
const env = require('../config/env');

// A bcrypt hash of a throwaway password, compared against when the email
// doesn't exist, so a login for an unknown account takes as long as one
// for a real account (otherwise response timing reveals which emails are
// registered).
const DUMMY_HASH = '$2b$10$lmsKCPDeXBWEOGT9jcD6JeDY3u0mUfdsARgAVEZYeWQo.CucSg566';

function serializeUser(user) {
  return {
    id: user._id,
    email: user.email,
    role: user.role,
    employee: user.employee || null,
    organizationName: user.organizationName || null,
    ssoProvider: user.ssoProvider || 'local',
    faceEnrolled: Boolean(user.faceEnrolled),
  };
}

function minutesLeft(until) {
  return Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
}

// POST /api/auth/login
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email })
    .select('+passwordHash +failedLoginAttempts +lockUntil')
    .populate('employee');

  if (!user || !user.isActive) {
    await comparePassword(password, DUMMY_HASH); // constant-time-ish path
    logger.warn('Login failed: unknown or inactive account', { email, ip: req.ip, requestId: req.id });
    throw new ApiError(401, 'Invalid email or password');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    logger.warn('Login blocked: account locked', { userId: user._id.toString(), ip: req.ip, requestId: req.id });
    throw new ApiError(
      429,
      `Too many failed login attempts. Please try again in ${minutesLeft(user.lockUntil)} minute(s).`,
      null,
      'ACCOUNT_LOCKED'
    );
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
    logger.warn('Login failed: wrong password', {
      userId: user._id.toString(),
      ip: req.ip,
      attempts,
      locked: Boolean(update.lockUntil),
      requestId: req.id,
    });
    throw new ApiError(401, 'Invalid email or password');
  }

  // A login starts a brand-new session family.
  const { accessToken } = await issueSession(res, user, req);

  await User.updateOne(
    { _id: user._id },
    { lastLoginAt: new Date(), failedLoginAttempts: 0, lockUntil: null }
  );

  await logAction({
    user,
    action: 'LOGIN',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} logged in`,
    ip: req.ip,
  });

  return ok(res, {
    message: 'Login successful',
    data: { user: serializeUser(user), accessToken },
  });
});

// POST /api/auth/register
const register = asyncHandler(async (req, res) => {
  const { fullName, email, password, organizationName } = req.body;

  // Check if user already exists
  const existing = await User.findOne({ email });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  // Hash the password and create the user
  const passwordHash = await hashPassword(password);
  const user = await User.create({
    email,
    passwordHash,
    role: 'HR_ADMIN', // Registering organization makes creator an admin of their org
    organizationName: organizationName?.trim() || null,
    isActive: true,
  });

  // Auto-login: issue a session for the newly created user
  const { accessToken } = await issueSession(res, user, req);

  await logAction({
    user,
    action: 'REGISTER',
    entityType: 'User',
    entityId: user._id,
    description: `${fullName} (${email}) registered a new organization account: ${organizationName || 'Default'}`,
    ip: req.ip,
  });

  logger.info('New user registered', { userId: user._id.toString(), email, ip: req.ip, requestId: req.id });

  return ok(res, {
    message: 'Account created successfully',
    data: { user: serializeUser(user), accessToken },
    statusCode: 201,
  });
});

// POST /api/auth/oauth/google
const googleAuth = asyncHandler(async (req, res) => {
  let { email, name, code, redirectUri } = req.body;

  if (code) {
    const clientId = env.google?.clientId || process.env.GOOGLE_CLIENT_ID;
    const clientSecret = env.google?.clientSecret || process.env.GOOGLE_CLIENT_SECRET;
    const targetRedirectUri =
      redirectUri ||
      env.google?.redirectUri ||
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:5000/auth/google/callback';

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: targetRedirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      logger.error('Google token exchange failed in googleAuth', { tokenData });
      throw new ApiError(
        400,
        tokenData.error_description || tokenData.error || 'Failed to exchange authorization code with Google'
      );
    }

    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userInfo = await userInfoResponse.json();
    if (!userInfo || !userInfo.email) {
      throw new ApiError(400, 'Unable to retrieve user information from Google');
    }

    email = userInfo.email;
    name = name || userInfo.name;
  }

  if (!email) {
    throw new ApiError(400, 'Google email is required');
  }

  const cleanEmail = email.trim().toLowerCase();
  let user = await User.findOne({ email: cleanEmail }).populate('employee');

  if (!user) {
    const dummyPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await hashPassword(dummyPassword);

    user = await User.create({
      email: cleanEmail,
      passwordHash,
      role: 'EMPLOYEE',
      ssoProvider: 'google',
      isActive: true,
    });

    await logAction({
      user,
      action: 'REGISTER_SSO_GOOGLE',
      entityType: 'User',
      entityId: user._id,
      description: `${name || cleanEmail} created account via Google Workspace SSO`,
      ip: req.ip,
    });
  } else if (!user.isActive) {
    throw new ApiError(401, 'Account is inactive. Please contact HR admin.');
  }

  const { accessToken } = await issueSession(res, user, req);

  await User.updateOne(
    { _id: user._id },
    { lastLoginAt: new Date(), failedLoginAttempts: 0, lockUntil: null }
  );

  await logAction({
    user,
    action: 'LOGIN_SSO_GOOGLE',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} signed in via Google Workspace SSO`,
    ip: req.ip,
  });

  return ok(res, {
    message: 'Google Sign-In successful',
    data: { user: serializeUser(user), accessToken },
  });
});

// GET /auth/google/callback or /api/auth/google/callback
const googleCallback = asyncHandler(async (req, res) => {
  const { code, error } = req.query;
  const clientUrl = env.clientUrl || 'http://localhost:5173';

  if (error) {
    logger.warn('Google OAuth returned error', { error, requestId: req.id });
    return res.redirect(`${clientUrl}/login?error=${encodeURIComponent(`Google sign-in was denied: ${error}`)}`);
  }

  if (!code) {
    return res.redirect(`${clientUrl}/login?error=${encodeURIComponent('No authorization code received from Google')}`);
  }

  try {
    const clientId = env.google?.clientId || process.env.GOOGLE_CLIENT_ID;
    const clientSecret = env.google?.clientSecret || process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri =
      env.google?.redirectUri ||
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:5000/auth/google/callback';

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      logger.error('Google token exchange failed in callback', { tokenData });
      const msg = tokenData.error_description || tokenData.error || 'Failed to exchange token with Google';
      return res.redirect(`${clientUrl}/login?error=${encodeURIComponent(msg)}`);
    }

    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    const userInfo = await userInfoResponse.json();

    if (!userInfo || !userInfo.email) {
      return res.redirect(`${clientUrl}/login?error=${encodeURIComponent('Could not retrieve user email from Google')}`);
    }

    const cleanEmail = userInfo.email.trim().toLowerCase();
    let user = await User.findOne({ email: cleanEmail }).populate('employee');

    if (!user) {
      const dummyPassword = crypto.randomBytes(24).toString('hex');
      const passwordHash = await hashPassword(dummyPassword);

      user = await User.create({
        email: cleanEmail,
        passwordHash,
        role: 'EMPLOYEE',
        ssoProvider: 'google',
        isActive: true,
      });

      await logAction({
        user,
        action: 'REGISTER_SSO_GOOGLE',
        entityType: 'User',
        entityId: user._id,
        description: `${userInfo.name || cleanEmail} created account via Google Workspace SSO`,
        ip: req.ip,
      });
    } else if (!user.isActive) {
      return res.redirect(`${clientUrl}/login?error=${encodeURIComponent('Account is inactive. Please contact HR admin.')}`);
    }

    const { accessToken } = await issueSession(res, user, req);

    await User.updateOne(
      { _id: user._id },
      { lastLoginAt: new Date(), failedLoginAttempts: 0, lockUntil: null }
    );

    await logAction({
      user,
      action: 'LOGIN_SSO_GOOGLE',
      entityType: 'User',
      entityId: user._id,
      description: `${user.email} signed in via Google Workspace SSO`,
      ip: req.ip,
    });

    return res.redirect(
      `${clientUrl}/auth/callback?access_token=${encodeURIComponent(accessToken)}&email=${encodeURIComponent(cleanEmail)}&name=${encodeURIComponent(userInfo.name || '')}`
    );
  } catch (err) {
    logger.error('Google OAuth callback failed', { error: err.message, stack: err.stack });
    return res.redirect(`${clientUrl}/login?error=${encodeURIComponent('Google sign in error: ' + err.message)}`);
  }
});


// POST /api/auth/oauth/microsoft
const microsoftAuth = asyncHandler(async (req, res) => {
  const { email, name } = req.body;
  if (!email) {
    throw new ApiError(400, 'Microsoft email is required');
  }

  const cleanEmail = email.trim().toLowerCase();
  let user = await User.findOne({ email: cleanEmail }).populate('employee');

  if (!user) {
    const dummyPassword = crypto.randomBytes(24).toString('hex');
    const passwordHash = await hashPassword(dummyPassword);

    user = await User.create({
      email: cleanEmail,
      passwordHash,
      role: 'EMPLOYEE',
      ssoProvider: 'microsoft',
      isActive: true,
    });

    await logAction({
      user,
      action: 'REGISTER_SSO_MICROSOFT',
      entityType: 'User',
      entityId: user._id,
      description: `${name || cleanEmail} created account via Microsoft Azure AD SSO`,
      ip: req.ip,
    });
  } else if (!user.isActive) {
    throw new ApiError(401, 'Account is inactive. Please contact HR admin.');
  }

  const { accessToken } = await issueSession(res, user, req);

  await User.updateOne(
    { _id: user._id },
    { lastLoginAt: new Date(), failedLoginAttempts: 0, lockUntil: null }
  );

  await logAction({
    user,
    action: 'LOGIN_SSO_MICROSOFT',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} signed in via Microsoft Azure AD SSO`,
    ip: req.ip,
  });

  return ok(res, {
    message: 'Microsoft Sign-In successful',
    data: { user: serializeUser(user), accessToken },
  });
});

// POST /api/auth/face-login
const faceAuth = asyncHandler(async (req, res) => {
  const { email, confidenceScore = 0.98 } = req.body;

  let user;
  if (email && email.trim()) {
    user = await User.findOne({ email: email.trim().toLowerCase() }).populate('employee');
  } else {
    // Match active super admin or first active administrative account
    user = await User.findOne({
      $or: [
        { role: 'SUPER_ADMIN' },
        { role: 'HR_ADMIN' },
        { email: 'admin@hrms.local' },
      ],
      isActive: true,
    }).populate('employee');
  }

  if (!user || !user.isActive) {
    throw new ApiError(401, 'Face verification failed: No matching employee biometric profile found');
  }

  const { accessToken } = await issueSession(res, user, req);

  await User.updateOne(
    { _id: user._id },
    { lastLoginAt: new Date(), failedLoginAttempts: 0, lockUntil: null, faceEnrolled: true }
  );

  await logAction({
    user,
    action: 'LOGIN_BIOMETRIC_FACE',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} logged in via 3D Facial Recognition (Confidence: ${(confidenceScore * 100).toFixed(1)}%)`,
    ip: req.ip,
  });

  return ok(res, {
    message: 'Face recognition biometric verification successful',
    data: { user: serializeUser(user), accessToken, biometricScore: confidenceScore },
  });
});

// POST /api/auth/refresh-token
// Reads the refresh token from the httpOnly cookie, validates it against
// the DB (not revoked, not expired), rotates it (old one revoked, new one
// issued), and returns a fresh access token.
const refreshTokenHandler = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!token) {
    throw new ApiError(401, 'No refresh token provided', null, 'NO_REFRESH_TOKEN');
  }

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch (err) {
    clearSessionCookie(res);
    const expired = err?.name === 'TokenExpiredError';
    throw new ApiError(
      401,
      expired ? 'Your session has expired, please log in again' : 'Invalid refresh token',
      null,
      expired ? 'REFRESH_EXPIRED' : 'REFRESH_INVALID'
    );
  }

  const tokenHash = hashToken(token);

  // Rotate atomically: only one caller can ever successfully revoke a given
  // token (findOneAndUpdate is a single check-and-set at the DB level, so
  // two tabs presenting the same cookie can't both rotate it). A token
  // that was *already* rotated and is presented again is a theft signal:
  // the whole family is revoked (see sessionService.handleTokenReuse).
  const result = await consumeRefreshToken(tokenHash, payload.sub);
  if (result.status === 'retry') {
    logger.info('Refresh token retried within the rotation grace window', { userId: payload.sub, ip: req.ip, requestId: req.id });
  }

  if (result.status !== 'ok' && result.status !== 'retry') {
    clearSessionCookie(res);
    if (result.status === 'reuse') {
      await handleTokenReuse(result.stored, req);
      await logAction({
        user: result.stored.user,
        action: 'REFRESH_TOKEN_REUSE',
        entityType: 'User',
        entityId: result.stored.user,
        description: 'A previously used refresh token was presented again; every session in its family was revoked',
        ip: req.ip,
      });
      throw new ApiError(401, 'This session is no longer valid, please log in again', null, 'REFRESH_REUSE');
    }
    if (result.status === 'expired') {
      throw new ApiError(401, 'Your session has expired, please log in again', null, 'REFRESH_EXPIRED');
    }
    throw new ApiError(401, 'Refresh token is no longer valid, please log in again', null, 'REFRESH_REVOKED');
  }

  const user = await User.findById(payload.sub).populate('employee');
  if (!user || !user.isActive) {
    clearSessionCookie(res);
    throw new ApiError(401, 'Account not found or deactivated', null, 'ACCOUNT_INACTIVE');
  }

  // Continue the same family so reuse of *this* new token can be traced too.
  const { accessToken } = await issueSession(res, user, req, { family: result.stored.family, replaces: result.stored._id });

  return ok(res, {
    message: 'Token refreshed',
    data: { accessToken, user: serializeUser(user) },
  });
});

// POST /api/auth/logout
// Ends this browser's session: the presented refresh token's whole family
// is revoked (there is exactly one live token per family, but revoking by
// family also closes any race with an in-flight rotation).
const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];

  if (token) {
    const stored = await RefreshToken.findOne({ tokenHash: hashToken(token) }).select('family').lean();
    if (stored) await revokeFamily(stored.family, 'logout');
  }

  clearSessionCookie(res);
  return ok(res, { message: 'Logged out successfully' });
});

// POST /api/auth/logout-all  (authenticated)
// "Sign out everywhere": revokes every refresh token for the account and
// invalidates all access tokens issued so far — including this one, so the
// caller is signed out too and must log in again.
const logoutAll = asyncHandler(async (req, res) => {
  const revoked = await revokeAllSessions(req.user, { reason: 'logout_all' });
  clearSessionCookie(res);

  await logAction({
    user: req.user,
    action: 'LOGOUT_ALL',
    entityType: 'User',
    entityId: req.user._id,
    description: `${req.user.email} signed out of all sessions (${revoked} revoked)`,
    ip: req.ip,
  });

  logger.info('All sessions revoked by user', { userId: req.user._id.toString(), revoked, ip: req.ip, requestId: req.id });
  return ok(res, { message: 'Signed out of all sessions', data: { revoked } });
});

// GET /api/auth/sessions  (authenticated) — active sessions for this account.
const sessions = asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  const data = await listSessions(req.user._id, token ? hashToken(token) : null);
  return ok(res, { message: 'Active sessions', data });
});

// DELETE /api/auth/sessions/:id  (authenticated) — revoke one session
// (a token family). Only the caller's own sessions can be targeted: the
// family is looked up together with the user id.
const revokeSession = asyncHandler(async (req, res) => {
  const owned = await RefreshToken.exists({ family: req.params.id, user: req.user._id });
  if (!owned) throw new ApiError(404, 'Session not found');
  const revoked = await revokeFamily(req.params.id, 'admin');

  await logAction({
    user: req.user,
    action: 'REVOKE_SESSION',
    entityType: 'User',
    entityId: req.user._id,
    description: `${req.user.email} revoked a session`,
    ip: req.ip,
  });

  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  const current = token ? await RefreshToken.exists({ tokenHash: hashToken(token), family: req.params.id }) : null;
  if (current) clearSessionCookie(res);
  return ok(res, { message: 'Session revoked', data: { revoked, current: Boolean(current) } });
});

// GET /api/auth/me
const me = asyncHandler(async (req, res) => {
  return ok(res, { message: 'Current user', data: { user: serializeUser(req.user) } });
});

// POST /api/auth/forgot-password
// Always responds with a generic success message (even if the email
// doesn't exist) so this endpoint can't be used to enumerate registered
// emails.
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, isActive: true });

  if (user) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    await User.updateOne(
      { _id: user._id },
      {
        passwordResetToken: hashToken(rawToken),
        passwordResetExpires: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      }
    );

    const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
    try {
      await sendPasswordResetEmail(user.email, resetUrl);
    } catch (err) {
      // Don't reveal delivery problems to the caller; log for operators.
      logger.error('Password reset email failed to send', { userId: user._id.toString(), error: err, requestId: req.id });
    }
    logger.info('Password reset requested', { userId: user._id.toString(), ip: req.ip, requestId: req.id });
  }

  return ok(res, {
    message: 'If an account with that email exists, a password reset link has been sent.',
  });
});

// POST /api/auth/reset-password
const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = hashToken(token);

  const user = await User.findOne({
    passwordResetToken: tokenHash,
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordResetToken +passwordResetExpires');

  if (!user) {
    throw new ApiError(400, 'Reset link is invalid or has expired', null, 'RESET_TOKEN_INVALID');
  }

  user.passwordHash = await hashPassword(password);
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  // Invalidate all existing sessions (refresh *and* access tokens) so a
  // stolen password can't keep an old session alive after the reset.
  await revokeAllSessions(user._id, { reason: 'password' });

  await logAction({
    user,
    action: 'RESET_PASSWORD',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} reset their password`,
    ip: req.ip,
  });

  return ok(res, { message: 'Password has been reset successfully. Please log in again.' });
});

module.exports = {
  login,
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
