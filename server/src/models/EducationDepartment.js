const mongoose = require('mongoose');

const educationDepartmentSchema = new mongoose.Schema({
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  code: { type: String, required: true, trim: true, uppercase: true, minlength: 2, maxlength: 24 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  head: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', default: null },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
}, { timestamps: true });

educationDepartmentSchema.index({ tenantId: 1, code: 1 }, { unique: true, name: 'education_department_tenant_code_unique' });
educationDepartmentSchema.index({ tenantId: 1, campus: 1, status: 1, name: 1 }, { name: 'education_department_tenant_campus_status' });
educationDepartmentSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('EducationDepartment', educationDepartmentSchema);
