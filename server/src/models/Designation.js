const mongoose = require('mongoose');

const designationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    description: { type: String, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true }
);

designationSchema.index({ tenantId: 1, code: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'designation_tenant_code_unique' });
designationSchema.index({ tenantId: 1, department: 1, status: 1 }, { name: 'designation_tenant_department_status' });
designationSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Designation', designationSchema);
