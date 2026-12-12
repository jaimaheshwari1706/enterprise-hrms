const mongoose = require('mongoose');

const PRODUCT_CODES = ['HRMS', 'EDUCATION'];
const ENTITLEMENT_STATUSES = ['ACTIVE', 'SUSPENDED', 'EXPIRED', 'PENDING'];

const featureSchema = new mongoose.Schema({
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
  enabled: { type: Boolean, default: true },
}, { _id: false });

const limitsSchema = new mongoose.Schema({
  employees: { type: Number, min: 0, default: null },
  students: { type: Number, min: 0, default: null },
  staff: { type: Number, min: 0, default: null },
  campuses: { type: Number, min: 0, default: null },
  attendanceSessionsPerMonth: { type: Number, min: 0, default: null },
}, { _id: false });

const productEntitlementSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  productCode: { type: String, enum: PRODUCT_CODES, required: true, uppercase: true },
  status: { type: String, enum: ENTITLEMENT_STATUSES, required: true, default: 'PENDING' },
  planCode: { type: String, trim: true, maxlength: 100, default: '' },
  externalPackageId: { type: String, trim: true, maxlength: 100, default: '' },
  externalLicenseId: { type: String, trim: true, maxlength: 100, default: '' },
  features: { type: [featureSchema], default: [] },
  limits: { type: limitsSchema, default: () => ({}) },
  validFrom: { type: Date, default: null },
  validUntil: { type: Date, default: null },
  source: { type: String, enum: ['ORGBUILDER', 'INTERNAL'], default: 'ORGBUILDER' },
  sourceRevision: { type: Number, min: 1, default: 1 },
  payloadHash: { type: String, required: true, maxlength: 64 },
  syncedAt: { type: Date, default: Date.now },
}, { timestamps: true, autoIndex: false });

productEntitlementSchema.index(
  { tenantId: 1, productCode: 1 },
  { unique: true, name: 'product_entitlement_tenant_product_unique' }
);
productEntitlementSchema.index(
  { tenantId: 1, status: 1, validUntil: 1 },
  { name: 'product_entitlement_status_expiry' }
);

productEntitlementSchema.statics.PRODUCT_CODES = PRODUCT_CODES;
productEntitlementSchema.statics.STATUSES = ENTITLEMENT_STATUSES;

module.exports = mongoose.model('ProductEntitlement', productEntitlementSchema);
