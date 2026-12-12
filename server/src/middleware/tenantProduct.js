const ApiError = require('../utils/ApiError');

// Lightweight product boundary used by the legacy HRMS route group. It checks
// the signed control-plane snapshot on Tenant, preserving existing customers
// that predate ProductEntitlement backfills. New Education routes use the
// stricter requireProduct() middleware, which also checks an active licence.
function requireTenantProduct(productCode) {
  const code = String(productCode || '').trim().toUpperCase();
  if (!['HRMS', 'EDUCATION'].includes(code)) throw new Error(`Unknown product code: ${productCode}`);
  return function checkTenantProduct(req, res, next) {
    if (!req.tenant || !req.tenantId) {
      return next(new ApiError(500, 'Product boundary requires a verified tenant context', null, 'TENANT_CONTEXT_MISSING'));
    }
    if (!Array.isArray(req.tenant.products) || !req.tenant.products.includes(code)) {
      return next(new ApiError(403, `The ${code} product is not enabled for this organization`, null, 'PRODUCT_NOT_ENABLED'));
    }
    return next();
  };
}

module.exports = requireTenantProduct;
