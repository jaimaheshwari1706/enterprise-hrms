const mongoose = require('mongoose');

// Stores only a hash of a service nonce. Unique index consumption prevents
// the same signed OrgBuilder request from being replayed concurrently.
const serviceRequestNonceSchema = new mongoose.Schema({
  keyId: { type: String, required: true, trim: true, maxlength: 100 },
  nonceHash: { type: String, required: true, maxlength: 64 },
  expiresAt: { type: Date, required: true },
}, { timestamps: true, autoIndex: false });

serviceRequestNonceSchema.index(
  { keyId: 1, nonceHash: 1 },
  { unique: true, name: 'service_nonce_key_nonce_unique' }
);
serviceRequestNonceSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'service_nonce_expiry_ttl' }
);

module.exports = mongoose.model('ServiceRequestNonce', serviceRequestNonceSchema);
