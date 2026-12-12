const mongoose = require('mongoose');

const facultySchema = new mongoose.Schema({
  facultyCode: { type: String, required: true, trim: true, uppercase: true, minlength: 1, maxlength: 40 },
  firstName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  lastName: { type: String, trim: true, maxlength: 80, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationDepartment', default: null },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
  designation: { type: String, trim: true, maxlength: 100, default: '' },
  joiningDate: { type: Date, required: true },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE', 'ON_LEAVE'], default: 'ACTIVE' },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
}, { timestamps: true });

facultySchema.index({ tenantId: 1, facultyCode: 1 }, { unique: true, name: 'faculty_tenant_code_unique' });
facultySchema.index({ tenantId: 1, campus: 1, status: 1, lastName: 1, firstName: 1 }, { name: 'faculty_tenant_campus_status_name' });
facultySchema.index({ tenantId: 1, employee: 1 }, { unique: true, partialFilterExpression: { employee: { $type: 'objectId' } }, name: 'faculty_tenant_employee_unique' });
facultySchema.plugin(require('./plugins/tenantScoped'));
facultySchema.virtual('fullName').get(function fullName() { return [this.firstName, this.lastName].filter(Boolean).join(' '); });
facultySchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Faculty', facultySchema);
