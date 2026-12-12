const mongoose = require('mongoose');

const academicYearSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 4, maxlength: 40 },
  code: { type: String, required: true, trim: true, uppercase: true, minlength: 4, maxlength: 24 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: { type: String, enum: ['PLANNED', 'CURRENT', 'COMPLETED', 'ARCHIVED'], default: 'PLANNED' },
  description: { type: String, trim: true, maxlength: 300, default: '' },
}, { timestamps: true });

academicYearSchema.pre('validate', function validateAcademicYear(next) {
  if (this.startDate && this.endDate && this.endDate <= this.startDate) {
    this.invalidate('endDate', 'End date must be after start date');
  }
  next();
});

academicYearSchema.index({ tenantId: 1, code: 1 }, { unique: true, name: 'academic_year_tenant_code_unique' });
academicYearSchema.index({ tenantId: 1, status: 1 }, { name: 'academic_year_tenant_status' });
academicYearSchema.index({ tenantId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'CURRENT' }, name: 'academic_year_one_current_per_tenant' });
academicYearSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('AcademicYear', academicYearSchema);
