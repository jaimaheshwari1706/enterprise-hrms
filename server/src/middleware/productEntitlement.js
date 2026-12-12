const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { ProductEntitlement } = require('../models');

function entitlementValidityFilter(now = new Date()) {
  return {
    status: 'ACTIVE',
    $and: [
      { $or: [{ validFrom: null }, { validFrom: { $exists: false } }, { validFrom: { $lte: now } }] },
      { $or: [{ validUntil: null }, { validUntil: { $exists: false } }, { validUntil: { $gte: now } }] },
    ],
  };
}

function requireProduct(productCode) {
  const code = String(productCode || '').trim().toUpperCase();
  if (!ProductEntitlement.PRODUCT_CODES.includes(code)) {
    throw new Error(`Unknown product entitlement code: ${productCode}`);
  }

  return asyncHandler(async (req, res, next) => {
    if (!req.tenantId || !req.tenant) {
      throw new ApiError(500, 'Product entitlement middleware requires a verified tenant context', null, 'TENANT_CONTEXT_MISSING');
    }
    if (!req.tenant.products.includes(code)) {
      throw new ApiError(403, `The ${code} product is not enabled for this organization`, null, 'PRODUCT_NOT_ENTITLED');
    }

    const entitlement = await ProductEntitlement.findOne({
      tenantId: req.tenantId,
      productCode: code,
      ...entitlementValidityFilter(),
    }).lean();

    if (!entitlement) {
      throw new ApiError(403, `The ${code} product does not have an active subscription`, null, 'PRODUCT_SUBSCRIPTION_INACTIVE');
    }

    req.productEntitlements = req.productEntitlements || {};
    req.productEntitlements[code] = entitlement;
    return next();
  });
}

function requireFeature(productCode, featureCode) {
  const code = String(productCode || '').trim().toUpperCase();
  const feature = String(featureCode || '').trim().toUpperCase();
  if (!feature) throw new Error('Feature code is required');

  const productGuard = requireProduct(code);
  return [
    productGuard,
    (req, res, next) => {
      const entitlement = req.productEntitlements?.[code];
      const enabled = entitlement?.features?.some((item) => item.code === feature && item.enabled === true);
      if (!enabled) {
        return next(new ApiError(403, `The ${feature} feature is not enabled for this organization`, null, 'FEATURE_NOT_ENTITLED'));
      }
      return next();
    },
  ];
}

module.exports = { requireProduct, requireFeature, entitlementValidityFilter };
