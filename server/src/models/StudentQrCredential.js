const mongoose = require('mongoose');

const studentQrCredentialSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  tokenHash: { type: String, required: true, unique: true },
  version: { type: Number, min: 1, required: true, default: 1 },
  status: { type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' },
  issuedAt: { type: Date, default: Date.now },
  revokedAt: { type: Date, default: null },
  issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

studentQrCredentialSchema.index({ tenantId: 1, student: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'ACTIVE' }, name: 'student_qr_one_active_credential' });
studentQrCredentialSchema.index({ tenantId: 1, tokenHash: 1 }, { unique: true, name: 'student_qr_tenant_token_unique' });
studentQrCredentialSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('StudentQrCredential', studentQrCredentialSchema);
