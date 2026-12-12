const mongoose = require('mongoose');

const guardianStudentLinkSchema = new mongoose.Schema({
  parentUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  relationship: { type: String, enum: ['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER'], default: 'GUARDIAN' },
  status: { type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' },
  linkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  linkedAt: { type: Date, default: Date.now },
  revokedAt: { type: Date, default: null },
}, { timestamps: true });

guardianStudentLinkSchema.index({ tenantId: 1, parentUser: 1, student: 1 }, { unique: true, name: 'guardian_student_link_unique' });
guardianStudentLinkSchema.index({ tenantId: 1, student: 1, status: 1 }, { name: 'guardian_link_student_status' });
guardianStudentLinkSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('GuardianStudentLink', guardianStudentLinkSchema);
