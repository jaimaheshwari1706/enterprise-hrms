const mongoose = require('mongoose');

const facultyAssignmentSchema = new mongoose.Schema({
  faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', required: true },
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  level: { type: String, enum: ['SCHOOL', 'COLLEGE'], required: true },
  schoolClass: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
  section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  semester: { type: Number, min: 1, max: 20, default: null },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

facultyAssignmentSchema.pre('validate', function validateAssignment(next) {
  if (this.level === 'SCHOOL') {
    if (!this.schoolClass) this.invalidate('schoolClass', 'School assignment requires a class');
    if (this.program || this.semester) this.invalidate('level', 'School assignment cannot contain college program fields');
  } else {
    if (!this.program || !this.semester) this.invalidate('program', 'College assignment requires a program and semester');
    if (this.schoolClass || this.section) this.invalidate('level', 'College assignment cannot contain school class fields');
  }
  next();
});

facultyAssignmentSchema.index(
  { tenantId: 1, faculty: 1, academicYear: 1, subject: 1, schoolClass: 1, section: 1, program: 1, semester: 1 },
  { unique: true, name: 'faculty_assignment_scope_unique' }
);
facultyAssignmentSchema.index({ tenantId: 1, faculty: 1, academicYear: 1, status: 1 }, { name: 'faculty_assignment_faculty_year_status' });
facultyAssignmentSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('FacultyAssignment', facultyAssignmentSchema);
