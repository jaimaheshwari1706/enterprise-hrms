const mongoose = require('mongoose');

const enrollmentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  level: { type: String, enum: ['SCHOOL', 'COLLEGE'], required: true },
  class: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
  section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationDepartment', default: null },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  semester: { type: Number, min: 1, max: 20, default: null },
  rollNumber: { type: String, trim: true, uppercase: true, maxlength: 40, default: '' },
  enrolledOn: { type: Date, required: true, default: Date.now },
  status: { type: String, enum: ['ENROLLED', 'COMPLETED', 'WITHDRAWN', 'TRANSFERRED'], default: 'ENROLLED' },
  remarks: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

enrollmentSchema.pre('validate', function validateEnrollmentStructure(next) {
  if (this.level === 'SCHOOL') {
    if (!this.class) this.invalidate('class', 'A school enrollment requires a class');
    if (!this.section) this.invalidate('section', 'A school enrollment requires a section');
    if (this.program || this.department || this.semester) this.invalidate('level', 'School enrollment cannot contain college program fields');
  } else if (this.level === 'COLLEGE') {
    if (!this.program) this.invalidate('program', 'A college enrollment requires a program');
    if (!this.department) this.invalidate('department', 'A college enrollment requires a department');
    if (!this.semester) this.invalidate('semester', 'A college enrollment requires a semester');
    if (this.class || this.section) this.invalidate('level', 'College enrollment cannot contain school class fields');
  }
  next();
});

enrollmentSchema.index({ tenantId: 1, academicYear: 1, student: 1 }, { unique: true, name: 'enrollment_tenant_year_student_unique' });
enrollmentSchema.index({ tenantId: 1, academicYear: 1, level: 1, status: 1 }, { name: 'enrollment_tenant_year_level_status' });
enrollmentSchema.index(
  { tenantId: 1, academicYear: 1, class: 1, section: 1, rollNumber: 1 },
  { unique: true, partialFilterExpression: { level: 'SCHOOL', rollNumber: { $type: 'string', $gt: '' } }, name: 'enrollment_school_roll_unique' }
);
enrollmentSchema.index(
  { tenantId: 1, academicYear: 1, program: 1, semester: 1, rollNumber: 1 },
  { unique: true, partialFilterExpression: { level: 'COLLEGE', rollNumber: { $type: 'string', $gt: '' } }, name: 'enrollment_college_roll_unique' }
);
enrollmentSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Enrollment', enrollmentSchema);
