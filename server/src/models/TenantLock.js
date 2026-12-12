const mongoose = require('mongoose');

// A short-lived distributed lock used for organization-wide invariants such
// as protecting the final active administrator. The tenant ObjectId is the
// lock's primary key, so all application instances contend on the same row.
const tenantLockSchema = new mongoose.Schema(
  {
    _id: { type: mongoose.Schema.Types.ObjectId, required: true },
    owner: { type: String, required: true },
    lockedUntil: { type: Date, required: true },
  },
  { versionKey: false, timestamps: false, collection: 'tenantlocks' }
);

tenantLockSchema.index({ lockedUntil: 1 }, { expireAfterSeconds: 0, name: 'tenant_lock_expiry' });

module.exports = mongoose.model('TenantLock', tenantLockSchema);
