const mongoose = require('mongoose');

const schoolClassSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
  code: { type: String, required: true, trim: true, uppercase: true, minlength: 1, maxlength: 24 },
  level: { type: Number, min: 0, max: 15, default: null },
  displayOrder: { type: Number, min: 0, max: 1000, default: 0 },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
}, { timestamps: true });

schoolClassSchema.index({ tenantId: 1, code: 1 }, { unique: true, name: 'school_class_tenant_code_unique' });
schoolClassSchema.index({ tenantId: 1, status: 1, displayOrder: 1 }, { name: 'school_class_tenant_status_order' });
schoolClassSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('SchoolClass', schoolClassSchema);
