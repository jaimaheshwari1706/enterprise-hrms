const mongoose = require('mongoose');

const leaveTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true }, // Casual Leave, Sick Leave, Paid Leave
    defaultDaysPerYear: { type: Number, required: true, default: 12 },
    description: { type: String, default: '' },
    // Paid leave keeps the salary whole; unpaid leave (loss of pay) can
    // reduce payable days when the organization's payroll policy enables
    // it. Defaults to paid so existing leave types behave exactly as before.
    isPaid: { type: Boolean, default: true },
  },
  { timestamps: true }
);

leaveTypeSchema.index({ tenantId: 1, name: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'leavetype_tenant_name_unique' });
leaveTypeSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('LeaveType', leaveTypeSchema);
