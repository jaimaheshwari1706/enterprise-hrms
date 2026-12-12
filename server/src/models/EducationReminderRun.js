const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  key: { type: String, required: true, trim: true, maxlength: 80 },
  owner: { type: String, default: '' },
  lockedUntil: { type: Date, default: null },
  lastCompletedAt: { type: Date, default: null },
  feeInvoiceCursor: { type: mongoose.Schema.Types.ObjectId, default: null },
  attendanceCursor: { type: mongoose.Schema.Types.ObjectId, default: null },
}, { timestamps: true });
schema.index({ tenantId: 1, key: 1 }, { unique: true, name: 'education_reminder_run_tenant_key_unique' });
schema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationReminderRun', schema);
