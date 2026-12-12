const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema({
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  schoolClass: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', required: true },
  name: { type: String, required: true, trim: true, uppercase: true, minlength: 1, maxlength: 20 },
  classTeacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', default: null },
  room: { type: String, trim: true, maxlength: 40, default: '' },
  capacity: { type: Number, min: 1, max: 500, default: 60 },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
}, { timestamps: true });

sectionSchema.index({ tenantId: 1, academicYear: 1, campus: 1, schoolClass: 1, name: 1 }, { unique: true, name: 'section_tenant_year_class_name_unique' });
sectionSchema.index({ tenantId: 1, academicYear: 1, schoolClass: 1, status: 1 }, { name: 'section_tenant_year_class_status' });
sectionSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Section', sectionSchema);
