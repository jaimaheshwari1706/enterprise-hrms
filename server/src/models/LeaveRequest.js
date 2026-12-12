const mongoose = require('mongoose');

const leaveRequestSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    leaveType: { type: mongoose.Schema.Types.ObjectId, ref: 'LeaveType', required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    days: { type: Number, required: true }, // computed at apply-time (inclusive day count)
    reason: { type: String, required: true },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Cancelled'],
      default: 'Pending',
    },
    approver: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    approverComment: { type: String, default: '' },
  },
  { timestamps: true }
);

leaveRequestSchema.index({ tenantId: 1, employee: 1, status: 1 }, { name: 'leave_tenant_employee_status' });
// Approval queue (status filter + newest first) and overlap detection
// (employee + date range) — both hit on every apply/list.
leaveRequestSchema.index({ tenantId: 1, status: 1, createdAt: -1 }, { name: 'leave_tenant_status_created' });
leaveRequestSchema.index({ tenantId: 1, employee: 1, startDate: 1, endDate: 1 }, { name: 'leave_tenant_employee_dates' });

leaveRequestSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('LeaveRequest', leaveRequestSchema);
