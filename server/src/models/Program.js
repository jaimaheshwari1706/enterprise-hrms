const mongoose = require('mongoose');

const programSchema = new mongoose.Schema({
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationDepartment', required: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  code: { type: String, required: true, trim: true, uppercase: true, minlength: 2, maxlength: 24 },
  award: { type: String, trim: true, maxlength: 80, default: '' },
  durationSemesters: { type: Number, required: true, min: 1, max: 20 },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
}, { timestamps: true });

programSchema.index({ tenantId: 1, code: 1 }, { unique: true, name: 'program_tenant_code_unique' });
programSchema.index({ tenantId: 1, department: 1, status: 1, name: 1 }, { name: 'program_tenant_department_status' });
programSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Program', programSchema);
