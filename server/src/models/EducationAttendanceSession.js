const mongoose = require('mongoose');

const educationAttendanceSessionSchema = new mongoose.Schema({
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  level: { type: String, enum: ['SCHOOL', 'COLLEGE'], required: true },
  schoolClass: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
  section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  semester: { type: Number, min: 1, max: 20, default: null },
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', required: true },
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'FacultyAssignment', required: true },
  sessionDate: { type: Date, required: true },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  method: { type: String, enum: ['ID_CARD_QR', 'DYNAMIC_QR', 'MANUAL'], required: true },
  status: { type: String, enum: ['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED', 'CANCELLED'], default: 'DRAFT' },
  currentChallengeHash: { type: String, default: null, select: false },
  currentChallengeExpiresAt: { type: Date, default: null, select: false },
  operationLockOwner: { type: String, default: null, select: false },
  operationLockExpiresAt: { type: Date, default: null, select: false },
  openedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  publishedAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

educationAttendanceSessionSchema.pre('validate', function validateSession(next) {
  if (this.endsAt && this.startsAt && this.endsAt <= this.startsAt) this.invalidate('endsAt', 'Session end must be after start');
  if (this.level === 'SCHOOL') {
    if (!this.schoolClass || !this.section) this.invalidate('section', 'School session requires class and section');
    if (this.program || this.semester || this.method === 'DYNAMIC_QR') this.invalidate('level', 'School session cannot use college fields or dynamic QR');
  } else {
    if (!this.program || !this.semester) this.invalidate('program', 'College session requires program and semester');
    if (this.schoolClass || this.section || this.method === 'ID_CARD_QR') this.invalidate('level', 'College session cannot use school fields or ID-card QR');
  }
  next();
});

educationAttendanceSessionSchema.index({ tenantId: 1, sessionDate: -1, status: 1 }, { name: 'education_attendance_tenant_date_status' });
educationAttendanceSessionSchema.index({ tenantId: 1, faculty: 1, sessionDate: -1 }, { name: 'education_attendance_tenant_faculty_date' });
educationAttendanceSessionSchema.index({ tenantId: 1, academicYear: 1, subject: 1, sessionDate: -1 }, { name: 'education_attendance_tenant_subject_date' });
educationAttendanceSessionSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationAttendanceSession', educationAttendanceSessionSchema);
