const mongoose = require('mongoose');

// Atomic sequence generator scoped to a tenant. `key` identifies the
// sequence (employeeId, payslip:YYYY-MM, ...); tenantId prevents one
// organization's numbering from affecting another organization's records.
const counterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

counterSchema.index({ tenantId: 1, key: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'counter_tenant_key_unique' });
counterSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Counter', counterSchema);
