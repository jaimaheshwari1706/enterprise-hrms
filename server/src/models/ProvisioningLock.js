const mongoose = require('mongoose');

// A named distributed lock for cross-tenant control-plane operations. It is
// separate from TenantLock because provisioning is a platform-level concern,
// not a lock owned by any one tenant.
const provisioningLockSchema = new mongoose.Schema({
  _id: { type: String, required: true, maxlength: 80 },
  owner: { type: String, required: true, maxlength: 100 },
  lockedUntil: { type: Date, required: true },
}, { versionKey: false, timestamps: false, collection: 'provisioninglocks', autoIndex: false });

provisioningLockSchema.index({ lockedUntil: 1 }, { expireAfterSeconds: 0, name: 'provisioning_lock_expiry' });

module.exports = mongoose.model('ProvisioningLock', provisioningLockSchema);
