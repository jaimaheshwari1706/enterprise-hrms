const crypto = require('crypto');
const { TenantSelection, User, TenantMembership, Tenant } = require('../models');
const { generateTenantSelectionToken, verifyTenantSelectionToken, hashToken, getTokenExpiry } = require('../utils/tokens');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { logAction } = require('./auditService');

function userAgent(req) {
  return String(req.get?.('user-agent') || '').slice(0, 200);
}

async function issueTenantSelection(user, memberships, req) {
  const jti = crypto.randomBytes(24).toString('hex');
  const token = generateTenantSelectionToken(user, jti);
  const expiresAt = getTokenExpiry(token);
  await TenantSelection.create({
    user: user._id,
    jtiHash: hashToken(jti),
    tokenVersion: user.tokenVersion || 0,
    expiresAt,
    createdByIp: req.ip,
    userAgent: userAgent(req),
  });

  return {
    requiresTenantSelection: true,
    selectionToken: token,
    expiresAt,
    tenants: memberships.map((membership) => ({
      id: membership.tenant._id,
      name: membership.tenant.name,
      slug: membership.tenant.slug,
      type: membership.tenant.type,
      role: membership.role,
    })),
  };
}

async function consumeTenantSelection(token, tenantId, req) {
  let payload;
  try {
    payload = verifyTenantSelectionToken(token);
  } catch (err) {
    const code = err?.name === 'TokenExpiredError' ? 'TENANT_SELECTION_EXPIRED' : 'TENANT_SELECTION_INVALID';
    throw new ApiError(401, 'Tenant selection has expired. Please sign in again.', null, code);
  }

  const now = new Date();
  const jtiHash = hashToken(payload.jti);
  const consumed = await TenantSelection.findOneAndUpdate(
    {
      jtiHash,
      user: payload.sub,
      tokenVersion: payload.ver,
      usedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { new: true }
  );

  if (!consumed) {
    const previous = await TenantSelection.findOne({ jtiHash, user: payload.sub }).select('usedAt family').lean();
    if (previous?.usedAt) {
      // Duplicate browser submissions are rejected and audited. We do not
      // revoke the winning session: a replay can be an innocent retry.
      logger.warn('Tenant selection token replay rejected', {
        userId: String(payload.sub),
        tenantId: String(tenantId),
        family: previous.family || undefined,
        ip: req.ip,
        requestId: req.id,
      });
      await logAction({
        user: payload.sub,
        action: 'TENANT_SELECTION_REPLAY',
        entityType: 'TenantSelection',
        description: `A previously consumed tenant-selection token was replayed${previous.family ? ` for session family ${previous.family}` : ''}`,
        ip: req.ip,
      });
      throw new ApiError(401, 'Tenant selection was already used. Please sign in again.', null, 'TENANT_SELECTION_REPLAY');
    }
    throw new ApiError(401, 'Tenant selection is invalid or expired. Please sign in again.', null, 'TENANT_SELECTION_INVALID');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive || (user.tokenVersion || 0) !== (payload.ver || 0)) {
    throw new ApiError(401, 'Tenant selection is no longer valid. Please sign in again.', null, 'TENANT_SELECTION_INVALID');
  }

  const membership = await TenantMembership.findOne({ user: user._id, tenant: tenantId, status: 'ACTIVE' });
  if (!membership) {
    throw new ApiError(403, 'You do not have access to this organization.', null, 'TENANT_MEMBERSHIP_REQUIRED');
  }
  const tenant = await Tenant.findById(membership.tenant);
  if (!tenant || tenant.status !== 'ACTIVE' || !Array.isArray(tenant.products) || tenant.products.length === 0) {
    throw new ApiError(403, 'This organization is not currently available.', null, 'TENANT_UNAVAILABLE');
  }

  return { user, membership, tenant, selection: consumed };
}

async function markSelectionFamily(selectionId, family) {
  if (!selectionId || !family) return;
  await TenantSelection.updateOne({ _id: selectionId, family: null }, { $set: { family } });
}

module.exports = { issueTenantSelection, consumeTenantSelection, markSelectionFamily };
