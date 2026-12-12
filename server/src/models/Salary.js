const mongoose = require('mongoose');

const salarySchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    basic: { type: Number, required: true, default: 0 },
    hra: { type: Number, required: true, default: 0 },
    allowances: { type: Number, required: true, default: 0 },
    deductions: { type: Number, required: true, default: 0 },
    effectiveFrom: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

salarySchema.index({ tenantId: 1, employee: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'salary_tenant_employee_unique' });
salarySchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Salary', salarySchema);
