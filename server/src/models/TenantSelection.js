const mongoose = require('mongoose');

// A tenant-selection challenge is intentionally short lived and single use.
// The raw JWT/JTI is never stored; only the JTI hash is persisted.
const tenantSelectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    jtiHash: { type: String, required: true, unique: true },
    tokenVersion: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    family: { type: String, default: null },
    createdByIp: { type: String, default: null },
    userAgent: { type: String, default: '' },
  },
  { timestamps: true }
);

tenantSelectionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'tenant_selection_expiry' });
tenantSelectionSchema.index({ user: 1, usedAt: 1, expiresAt: 1 }, { name: 'tenant_selection_user_state' });

module.exports = mongoose.model('TenantSelection', tenantSelectionSchema);
