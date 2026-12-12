const mongoose = require('mongoose');
const { syncOrganizationSchema, syncOrganizationStatusSchema } = require('../../src/validations/orgBuilderProvisioning.validation');
const { ProductEntitlement, ServiceRequestNonce, ProvisioningLock } = require('../../src/models');
const { safeEqualHex } = require('../../src/middleware/orgBuilderServiceAuth');
const { entitlementValidityFilter } = require('../../src/middleware/productEntitlement');

const validPayload = () => ({
  externalOrgId: 'ORGBUILDER:42',
  name: 'Acme Corporation',
  slug: 'acme-corporation-42',
  type: 'CORPORATE',
  products: ['HRMS'],
  entitlements: [{
    productCode: 'HRMS',
    status: 'ACTIVE',
    planCode: '3',
    externalPackageId: '3',
    externalLicenseId: 'ubihrm-42',
    features: [{ code: 'EMPLOYEES', enabled: true }, { code: 'ATTENDANCE', enabled: true }],
    limits: { employees: 250 },
    validFrom: '2026-01-01T00:00:00.000Z',
    validUntil: '2027-01-01T23:59:59.000Z',
  }],
  sourceRevision: 1,
  linkDefaultTenant: false,
});

describe('OrgBuilder provisioning request validation', () => {
  it('accepts a valid signed provisioning payload shape', () => {
    expect(syncOrganizationSchema.safeParse(validPayload()).success).toBe(true);
  });

  it('rejects unknown top-level fields rather than silently trusting them', () => {
    const payload = { ...validPayload(), tenantId: new mongoose.Types.ObjectId().toString() };
    expect(syncOrganizationSchema.safeParse(payload).success).toBe(false);
  });

  it('rejects duplicate or invalid product entitlement values at the schema boundary', () => {
    const payload = validPayload();
    payload.entitlements[0].limits = { employees: -1 };
    expect(syncOrganizationSchema.safeParse(payload).success).toBe(false);
  });

  it('accepts only ACTIVE, SUSPENDED or EXPIRED lifecycle updates', () => {
    expect(syncOrganizationStatusSchema.safeParse({ externalOrgId: 'ORGBUILDER:42', status: 'SUSPENDED' }).success).toBe(true);
    expect(syncOrganizationStatusSchema.safeParse({ externalOrgId: 'ORGBUILDER:42', status: 'PROVISIONING' }).success).toBe(false);
  });
});

describe('OrgBuilder service-auth primitives', () => {
  it('compares valid equal hex signatures safely', () => {
    const signature = 'a'.repeat(64);
    expect(safeEqualHex(signature, signature)).toBe(true);
  });

  it('rejects unequal or malformed signatures', () => {
    expect(safeEqualHex('a'.repeat(64), 'b'.repeat(64))).toBe(false);
    expect(safeEqualHex('not-a-signature', 'not-a-signature')).toBe(false);
  });
});

describe('OrgBuilder provisioning models', () => {
  it('declares tenant-scoped unique entitlement indexes', () => {
    const index = ProductEntitlement.schema.indexes().find(([, options]) => options.name === 'product_entitlement_tenant_product_unique');
    expect(index[0]).toEqual({ tenantId: 1, productCode: 1 });
    expect(index[1].unique).toBe(true);
  });

  it('declares a platform-level provisioning lock with a TTL index', () => {
    const index = ProvisioningLock.schema.indexes().find(([, options]) => options.name === 'provisioning_lock_expiry');
    expect(index[0]).toEqual({ lockedUntil: 1 });
    expect(index[1].expireAfterSeconds).toBe(0);
  });

  it('declares a unique nonce key and TTL expiry index', () => {
    const indexes = ServiceRequestNonce.schema.indexes();
    expect(indexes.some(([fields, options]) => fields.keyId === 1 && fields.nonceHash === 1 && options.unique === true)).toBe(true);
    expect(indexes.some(([fields, options]) => fields.expiresAt === 1 && options.expireAfterSeconds === 0)).toBe(true);
  });
});

describe('Product entitlement validity filter', () => {
  it('requires active status and checks start/end dates', () => {
    const now = new Date('2026-11-24T00:00:00.000Z');
    const filter = entitlementValidityFilter(now);
    expect(filter.status).toBe('ACTIVE');
    expect(filter.$and).toHaveLength(2);
    expect(filter.$and[0].$or[2].validFrom.$lte).toBe(now);
    expect(filter.$and[1].$or[2].validUntil.$gte).toBe(now);
  });
});
