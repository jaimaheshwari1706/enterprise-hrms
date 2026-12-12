const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    head: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true }
);

departmentSchema.index({ tenantId: 1, code: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'department_tenant_code_unique' });
departmentSchema.index({ tenantId: 1, name: 1 }, { name: 'department_tenant_name' });
departmentSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Department', departmentSchema);
