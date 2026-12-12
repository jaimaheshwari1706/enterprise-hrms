const mongoose = require('mongoose');

// A Tenant is a SaaS customer: one company, school or college that uses the
// platform. It is deliberately NOT the same thing as `Organization`, which
// stays the HRMS-level settings document (working days, holidays, payroll
// policy) and becomes tenant-specific in Phase 1B.
//
//   Tenant       -> "who is the customer" (SaaS level)
//   Organization -> "how does this customer run HR" (application level)

const TENANT_TYPES = ['CORPORATE', 'SCHOOL', 'COLLEGE'];
const TENANT_STATUSES = ['PROVISIONING', 'ACTIVE', 'SUSPENDED', 'EXPIRED'];
const TENANT_PRODUCTS = ['HRMS', 'EDUCATION'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Phase 1A runs in single-default-tenant compatibility mode: nothing in the
// app is tenant-scoped yet (that is Phase 1B), so a second tenant would see
// the first tenant's data. This is a code-level lock rather than an
// environment toggle on purpose: lifting it must be a reviewed change that
// ships together with the 1B work, not a config value someone flips by
// accident in production.
//
// It is defence in depth, not the only barrier: no endpoint creates tenants
// in 1A, and the check below is app-level (it does not stop raw driver
// writes or a race between two simultaneous inserts).
const SINGLE_TENANT_MODE = true;

function shouldBlockNewTenant(existingCount) {
  return SINGLE_TENANT_MODE && existingCount >= 1;
}

const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    // URL-safe, human-readable identifier. Lower-case letters, digits and
    // single hyphens only, so it is safe in URLs and subdomains.
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 60,
      match: [SLUG_RE, 'Slug may contain only lower-case letters, digits and single hyphens'],
    },
    type: { type: String, enum: TENANT_TYPES, default: 'CORPORATE' },
    // New tenants start as PROVISIONING and only become ACTIVE once setup
    // completes, so a half-created tenant can never be used by accident.
    status: { type: String, enum: TENANT_STATUSES, default: 'PROVISIONING' },
    // Which products this tenant has bought. Entitlement details
    // (features, limits, subscription dates) arrive with OrgBuilder
    // provisioning in Phase 2 — nothing here is enforced beyond this list.
    products: {
      type: [{ type: String, enum: TENANT_PRODUCTS }],
      default: ['HRMS'],
      validate: [
        { validator: (v) => Array.isArray(v) && v.length > 0, message: 'A tenant needs at least one product' },
        { validator: (v) => new Set(v).size === v.length, message: 'Products must not repeat' },
      ],
    },
    // The organization's id in OrgBuilder (the central control panel).
    // Left unset (not null) for tenants that did not come from OrgBuilder,
    // so the partial unique index below ignores them.
    externalOrgId: { type: String, trim: true, maxlength: 100, default: undefined },
    // The tenant that holds the data which existed before multi-tenancy.
    // At most one tenant can be the default (partial unique index).
    isDefault: { type: Boolean, default: false },
    // Monotonic OrgBuilder snapshot version. Internal provisioning rejects
    // stale revisions so delayed HTTP retries cannot roll entitlements back.
    orgBuilderRevision: { type: Number, min: 0, default: 0 },
    orgBuilderPayloadHash: { type: String, maxlength: 64, default: '' },
    orgBuilderSyncedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

tenantSchema.index({ slug: 1 }, { unique: true, name: 'tenant_slug_unique' });
tenantSchema.index(
  { externalOrgId: 1 },
  { unique: true, partialFilterExpression: { externalOrgId: { $type: 'string' } }, name: 'tenant_externalOrgId_unique' }
);
tenantSchema.index(
  { isDefault: 1 },
  { unique: true, partialFilterExpression: { isDefault: true }, name: 'tenant_single_default' }
);

tenantSchema.pre('validate', async function enforceSingleTenantMode() {
  if (!this.isNew) return;
  const existing = await this.constructor.countDocuments();
  if (shouldBlockNewTenant(existing)) {
    const err = new Error('A second tenant cannot be created: the platform is in single-default-tenant mode until Phase 1B is complete.');
    err.code = 'SINGLE_TENANT_MODE';
    throw err;
  }
});

tenantSchema.statics.TYPES = TENANT_TYPES;
tenantSchema.statics.STATUSES = TENANT_STATUSES;
tenantSchema.statics.PRODUCTS = TENANT_PRODUCTS;
tenantSchema.statics.SLUG_RE = SLUG_RE;
tenantSchema.statics.shouldBlockNewTenant = shouldBlockNewTenant;

module.exports = mongoose.model('Tenant', tenantSchema);
