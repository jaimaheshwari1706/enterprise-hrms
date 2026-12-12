const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true }, // e.g. LOGIN, CREATE_EMPLOYEE, APPROVE_LEAVE
    entityType: { type: String, required: true }, // e.g. Employee, LeaveRequest
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    description: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true }
);

auditLogSchema.index({ tenantId: 1, entityType: 1, entityId: 1 }, { name: 'audit_tenant_entity' });
auditLogSchema.index({ tenantId: 1, createdAt: -1 }, { name: 'audit_tenant_created' });
auditLogSchema.index({ tenantId: 1, action: 1, createdAt: -1 }, { name: 'audit_tenant_action_created' });
auditLogSchema.plugin(require('./plugins/tenantScoped'), { required: false });

module.exports = mongoose.model('AuditLog', auditLogSchema);
