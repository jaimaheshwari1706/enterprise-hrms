const crypto = require('crypto');
const mongoose = require('mongoose');
const { Tenant, ProvisioningLock, TenantMembership, RefreshToken, User, ProductEntitlement } = require('../models');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

// A named lock serializes OrgBuilder snapshots across all Node instances.
const PROVISIONING_LOCK_ID = 'orgbuilder-tenant-provisioning';
const LOCK_LEASE_MS = 30000;
const LOCK_WAIT_MS = 5000;

function normaliseName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.keys(value).sort().reduce((result, key) => {
      result[key] = stableValue(value[key]);
      return result;
    }, {});
  }
  return value;
}

function payloadHash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(stableValue(value))).digest('hex');
}

function parseDate(value, field) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ApiError(422, `${field} must be a valid ISO date`, null, 'PROVISIONING_DATE_INVALID');
  }
  return date;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withProvisioningLock(work) {
  const owner = crypto.randomUUID();
  const deadline = Date.now() + LOCK_WAIT_MS;
  let acquired = false;

  while (Date.now() < deadline) {
    const now = new Date();
    try {
      const lock = await ProvisioningLock.findOneAndUpdate(
        {
          _id: PROVISIONING_LOCK_ID,
          $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: { $exists: false } }],
        },
        { $set: { owner, lockedUntil: new Date(now.getTime() + LOCK_LEASE_MS) } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).lean();
      if (lock?.owner === owner) {
        acquired = true;
        break;
      }
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
    await wait(50);
  }

  if (!acquired) throw new ApiError(409, 'Organization provisioning is busy. Retry shortly.', null, 'PROVISIONING_BUSY');
  try {
    return await work();
  } finally {
    await ProvisioningLock.deleteOne({ _id: PROVISIONING_LOCK_ID, owner }).catch((err) => {
      logger.warn('Could not release OrgBuilder provisioning lock', { error: err });
    });
  }
}

function validateProductSet(products, entitlements) {
  const productSet = new Set(products);
  const entitlementSet = new Set(entitlements.map((item) => item.productCode));
  if (productSet.size !== products.length || entitlementSet.size !== entitlements.length) {
    throw new ApiError(422, 'Products and entitlements must not contain duplicates', null, 'PROVISIONING_PRODUCT_DUPLICATE');
  }
  if (productSet.size !== entitlementSet.size || [...productSet].some((code) => !entitlementSet.has(code))) {
    throw new ApiError(422, 'Every provisioned product must have exactly one entitlement', null, 'PROVISIONING_ENTITLEMENT_MISMATCH');
  }
}

function validateEntitlements(input) {
  // Validate all entitlement documents before the first write. This avoids
  // predictable schema errors leaving an existing tenant half-updated.
  for (const item of input.entitlements) {
    const payload = {
      productCode: item.productCode,
      status: item.status,
      planCode: item.planCode || '',
      externalPackageId: item.externalPackageId || '',
      externalLicenseId: item.externalLicenseId || '',
      features: item.features || [],
      limits: item.limits || {},
      validFrom: parseDate(item.validFrom, 'validFrom'),
      validUntil: parseDate(item.validUntil, 'validUntil'),
    };
    const probe = new ProductEntitlement({
      tenantId: new mongoose.Types.ObjectId(),
      ...payload,
      source: 'ORGBUILDER',
      sourceRevision: input.sourceRevision,
      payloadHash: payloadHash(item),
    });
    const validationError = probe.validateSync();
    if (validationError) {
      throw new ApiError(422, `Invalid ${item.productCode} entitlement`, validationError.message, 'PROVISIONING_ENTITLEMENT_INVALID');
    }
  }
}

async function upsertEntitlements(tenant, input, revision) {
  const seen = new Set();
  for (const item of input.entitlements) {
    const hash = payloadHash(item);
    const filter = { tenantId: tenant._id, productCode: item.productCode };
    const existing = await ProductEntitlement.findOne(filter).lean();
    if (existing && Number(existing.sourceRevision || 0) > revision) {
      throw new ApiError(409, `A newer ${item.productCode} entitlement revision already exists`, null, 'PROVISIONING_STALE_REVISION');
    }
    if (existing && Number(existing.sourceRevision || 0) === revision && existing.payloadHash !== hash) {
      throw new ApiError(409, `The ${item.productCode} entitlement was already synced with a different payload at this revision`, null, 'PROVISIONING_REVISION_CONFLICT');
    }

    await ProductEntitlement.findOneAndUpdate(
      filter,
      {
        $set: {
          status: item.status,
          planCode: item.planCode || '',
          externalPackageId: item.externalPackageId || '',
          externalLicenseId: item.externalLicenseId || '',
          features: item.features || [],
          limits: item.limits || {},
          validFrom: parseDate(item.validFrom, 'validFrom'),
          validUntil: parseDate(item.validUntil, 'validUntil'),
          source: 'ORGBUILDER',
          sourceRevision: revision,
          payloadHash: hash,
          syncedAt: new Date(),
        },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    seen.add(item.productCode);
  }

  // A full OrgBuilder product snapshot is authoritative. Products removed
  // from the subscription are suspended, never hard-deleted (auditability).
  await ProductEntitlement.updateMany(
    { tenantId: tenant._id, productCode: { $nin: [...seen] }, source: 'ORGBUILDER', status: { $ne: 'SUSPENDED' } },
    { $set: { status: 'SUSPENDED', syncedAt: new Date() } }
  );
}

async function resolveTenant(input, revision, requestHash) {
  let tenant = await Tenant.findOne({ externalOrgId: input.externalOrgId });
  let created = false;
  let linkDefaultTenant = false;

  if (!tenant && input.linkDefaultTenant === true) {
    const count = await Tenant.countDocuments({});
    const defaultTenant = await Tenant.findOne({ isDefault: true });
    if (count !== 1 || !defaultTenant) {
      throw new ApiError(409, 'Default tenant linking is only allowed when exactly one default tenant exists', null, 'DEFAULT_TENANT_LINK_NOT_ALLOWED');
    }
    if (defaultTenant.externalOrgId && defaultTenant.externalOrgId !== input.externalOrgId) {
      throw new ApiError(409, 'The default tenant is already linked to another OrgBuilder organization', null, 'DEFAULT_TENANT_ALREADY_LINKED');
    }
    if (defaultTenant.type !== input.type || normaliseName(defaultTenant.name) !== normaliseName(input.name)) {
      throw new ApiError(409, 'OrgBuilder organization does not match the existing default tenant name and type', null, 'DEFAULT_TENANT_MISMATCH');
    }
    tenant = defaultTenant;
    linkDefaultTenant = true;
  }

  if (!tenant) {
    const tenantCount = await Tenant.countDocuments({});
    if (Tenant.shouldBlockNewTenant(tenantCount)) {
      throw new ApiError(
        409,
        'A second tenant cannot be provisioned while SINGLE_TENANT_MODE is enabled. Complete the Phase 1B release gate first.',
        null,
        'SINGLE_TENANT_MODE_ACTIVE'
      );
    }

    tenant = await Tenant.create({
      name: input.name,
      slug: input.slug,
      type: input.type,
      status: 'PROVISIONING',
      products: input.products,
      externalOrgId: input.externalOrgId,
      isDefault: false,
      orgBuilderRevision: 0,
      orgBuilderPayloadHash: '',
    });
    created = true;
  } else {
    if (tenant.type !== input.type) {
      throw new ApiError(409, 'Changing an existing tenant type requires a reviewed migration', null, 'TENANT_TYPE_CHANGE_REQUIRES_REVIEW');
    }
    const currentRevision = Number(tenant.orgBuilderRevision || 0);
    if (currentRevision > revision) {
      throw new ApiError(409, 'A newer organization snapshot has already been applied', null, 'PROVISIONING_STALE_REVISION');
    }
    if (currentRevision === revision && tenant.orgBuilderPayloadHash && tenant.orgBuilderPayloadHash !== requestHash) {
      throw new ApiError(409, 'This OrgBuilder revision was already applied with a different payload', null, 'PROVISIONING_REVISION_CONFLICT');
    }
  }

  return { tenant, created, linkDefaultTenant };
}

async function syncOrganization(input) {
  validateProductSet(input.products, input.entitlements);
  validateEntitlements(input);
  const revision = input.sourceRevision;
  const requestHash = payloadHash({
    externalOrgId: input.externalOrgId,
    name: input.name,
    slug: input.slug,
    type: input.type,
    products: input.products,
    entitlements: input.entitlements,
    linkDefaultTenant: input.linkDefaultTenant === true,
  });

  return withProvisioningLock(async () => {
    const { tenant, created, linkDefaultTenant } = await resolveTenant(input, revision, requestHash);
    try {
      // Entitlements are written before the tenant revision marker. If a
      // database interruption happens mid-snapshot, OrgBuilder retries with
      // a higher revision and the next snapshot reconciles the full set.
      await upsertEntitlements(tenant, input, revision);

      tenant.name = input.name;
      tenant.products = input.products;
      if (linkDefaultTenant) tenant.externalOrgId = input.externalOrgId;
      tenant.orgBuilderRevision = revision;
      tenant.orgBuilderPayloadHash = requestHash;
      tenant.orgBuilderSyncedAt = new Date();
      await tenant.save();
    } catch (err) {
      if (created) {
        await ProductEntitlement.deleteMany({ tenantId: tenant._id, source: 'ORGBUILDER' }).catch(() => {});
        await Tenant.deleteOne({ _id: tenant._id, status: 'PROVISIONING' }).catch(() => {});
      }
      throw err;
    }

    return {
      tenantId: String(tenant._id),
      externalOrgId: tenant.externalOrgId,
      status: tenant.status,
      products: tenant.products,
      created,
      requiresActivation: tenant.status === 'PROVISIONING',
      syncedAt: tenant.orgBuilderSyncedAt,
    };
  });
}

async function setOrganizationStatus({ externalOrgId, status, reason = '' }) {
  return withProvisioningLock(async () => {
    const tenant = await Tenant.findOne({ externalOrgId });
    if (!tenant) throw new ApiError(404, 'OrgBuilder organization is not linked to a tenant', null, 'TENANT_MAPPING_NOT_FOUND');

    if (status === 'ACTIVE') {
      const activeEntitlement = await ProductEntitlement.exists({
        tenantId: tenant._id,
        productCode: { $in: tenant.products },
        status: 'ACTIVE',
        $and: [
          { $or: [{ validFrom: null }, { validFrom: { $exists: false } }, { validFrom: { $lte: new Date() } }] },
          { $or: [{ validUntil: null }, { validUntil: { $exists: false } }, { validUntil: { $gte: new Date() } }] },
        ],
      });
      if (!activeEntitlement) {
        throw new ApiError(409, 'Tenant cannot be activated without at least one currently valid ACTIVE product entitlement', null, 'TENANT_PRODUCT_ENTITLEMENT_REQUIRED');
      }

      const adminMemberships = await TenantMembership.find({
        tenant: tenant._id,
        role: { $in: ['SUPER_ADMIN', 'HR_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'] },
        status: 'ACTIVE',
      }).select('user').lean();
      const userIds = adminMemberships.map((membership) => membership.user);
      const activeAdmin = userIds.length ? await User.exists({ _id: { $in: userIds }, isActive: true }) : null;
      if (!activeAdmin) {
        throw new ApiError(409, 'Tenant cannot be activated until at least one active organization administrator (HR_ADMIN, SUPER_ADMIN, INSTITUTION_ADMIN or PRINCIPAL) exists', null, 'TENANT_ADMIN_REQUIRED');
      }
    }

    const previousStatus = tenant.status;
    tenant.status = status;
    await tenant.save();

    if (previousStatus !== status && (status === 'SUSPENDED' || status === 'EXPIRED')) {
      await TenantMembership.updateMany({ tenant: tenant._id, status: 'ACTIVE' }, { $inc: { sessionVersion: 1 } });
      await RefreshToken.updateMany(
        { tenant: tenant._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'admin' } }
      );
    }

    logger.info('OrgBuilder tenant status synchronized', {
      externalOrgId,
      tenantId: String(tenant._id),
      status,
      reason: String(reason).slice(0, 250),
    });

    return { tenantId: String(tenant._id), externalOrgId, status: tenant.status };
  });
}

module.exports = { syncOrganization, setOrganizationStatus, payloadHash, withProvisioningLock };
