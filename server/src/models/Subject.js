const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  code: { type: String, required: true, trim: true, uppercase: true, minlength: 2, maxlength: 24 },
  subjectType: { type: String, enum: ['CORE', 'ELECTIVE', 'OPTIONAL'], default: 'CORE' },
  schoolClass: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  semester: { type: Number, min: 1, max: 20, default: null },
  credits: { type: Number, min: 0, max: 30, default: 0 },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
}, { timestamps: true });

subjectSchema.pre('validate', function validateAcademicLevel(next) {
  const hasSchoolClass = Boolean(this.schoolClass);
  const hasProgram = Boolean(this.program);
  if (hasSchoolClass === hasProgram) {
    this.invalidate('schoolClass', 'Select exactly one school class or college program');
    this.invalidate('program', 'Select exactly one school class or college program');
  }
  if (hasSchoolClass && this.semester != null) this.invalidate('semester', 'School subjects do not use semesters');
  if (hasProgram && !this.semester) this.invalidate('semester', 'A college subject requires a semester');
  next();
});

subjectSchema.index({ tenantId: 1, schoolClass: 1, code: 1 }, { unique: true, partialFilterExpression: { schoolClass: { $type: 'objectId' } }, name: 'subject_tenant_school_class_code_unique' });
subjectSchema.index({ tenantId: 1, program: 1, semester: 1, code: 1 }, { unique: true, partialFilterExpression: { program: { $type: 'objectId' } }, name: 'subject_tenant_program_semester_code_unique' });
subjectSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Subject', subjectSchema);
