const mongoose = require('mongoose');
const educationExamSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  examType: { type: String, enum: ['UNIT_TEST', 'MIDTERM', 'FINAL', 'PRACTICAL', 'ASSIGNMENT', 'OTHER'], default: 'OTHER' },
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  level: { type: String, enum: ['SCHOOL', 'COLLEGE'], required: true },
  schoolClass: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
  section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  semester: { type: Number, min: 1, max: 20, default: null },
  examDate: { type: Date, required: true },
  totalMarks: { type: Number, required: true, min: 1, max: 10000 },
  passingMarks: { type: Number, required: true, min: 0, max: 10000 },
  status: { type: String, enum: ['SCHEDULED', 'COMPLETED', 'PUBLISHED', 'CANCELLED'], default: 'SCHEDULED' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
educationExamSchema.pre('validate', function validateExam(next) {
  if (this.passingMarks > this.totalMarks) this.invalidate('passingMarks', 'Passing marks cannot exceed total marks');
  if (this.level === 'SCHOOL' && (!this.schoolClass || !this.section || this.program || this.semester)) this.invalidate('level', 'School exams require class and section only');
  if (this.level === 'COLLEGE' && (!this.program || !this.semester || this.schoolClass || this.section)) this.invalidate('level', 'College exams require program and semester only');
  next();
});
educationExamSchema.index({ tenantId: 1, academicYear: 1, subject: 1, examDate: 1 }, { name: 'education_exam_year_subject_date' });
educationExamSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationExam', educationExamSchema);
