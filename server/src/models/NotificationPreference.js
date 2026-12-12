const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  emailEnabled: { type: Boolean, default: false },
  emailTypes: { type: [String], enum: ['LEAVE', 'EMPLOYEE', 'PAYROLL', 'GENERAL', 'EDUCATION', 'FEES', 'ATTENDANCE', 'EXAM', 'FACILITY'], default: ['FEES', 'ATTENDANCE', 'EXAM', 'FACILITY'] },
  lowAttendanceThreshold: { type: Number, min: 1, max: 100, default: 75 },
  feeRemindersEnabled: { type: Boolean, default: true },
  attendanceAlertsEnabled: { type: Boolean, default: true },
}, { timestamps: true });
schema.index({ tenantId: 1, user: 1 }, { unique: true, name: 'notification_preference_tenant_user_unique' });
schema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('NotificationPreference', schema);
