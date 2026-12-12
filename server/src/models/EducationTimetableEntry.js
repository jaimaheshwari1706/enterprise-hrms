const mongoose = require('mongoose');

const educationTimetableEntrySchema = new mongoose.Schema({
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  level: { type: String, enum: ['SCHOOL', 'COLLEGE'], required: true },
  dayOfWeek: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday ... 6 = Saturday
  startMinute: { type: Number, min: 0, max: 1439, required: true },
  endMinute: { type: Number, min: 1, max: 1440, required: true },
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', required: true },
  schoolClass: { type: mongoose.Schema.Types.ObjectId, ref: 'SchoolClass', default: null },
  section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', default: null },
  semester: { type: Number, min: 1, max: 20, default: null },
  room: { type: String, trim: true, uppercase: true, maxlength: 40, default: '' },
  effectiveFrom: { type: Date, required: true },
  effectiveUntil: { type: Date, required: true },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

educationTimetableEntrySchema.pre('validate', function validateTimetableEntry(next) {
  if (this.endMinute <= this.startMinute) this.invalidate('endMinute', 'End time must be after start time');
  if (this.effectiveFrom && this.effectiveUntil && this.effectiveUntil < this.effectiveFrom) {
    this.invalidate('effectiveUntil', 'Effective-until date must not be before effective-from date');
  }
  if (this.level === 'SCHOOL') {
    if (!this.schoolClass || !this.section) this.invalidate('section', 'School timetable entries require a class and section');
    if (this.program || this.semester) this.invalidate('level', 'School timetable entries cannot contain college fields');
  } else if (this.level === 'COLLEGE') {
    if (!this.program || !this.semester) this.invalidate('program', 'College timetable entries require a program and semester');
    if (this.schoolClass || this.section) this.invalidate('level', 'College timetable entries cannot contain school fields');
  }
  next();
});

educationTimetableEntrySchema.index({ tenantId: 1, academicYear: 1, dayOfWeek: 1, status: 1, startMinute: 1 }, { name: 'edu_timetable_tenant_year_day_status' });
educationTimetableEntrySchema.index({ tenantId: 1, faculty: 1, dayOfWeek: 1, status: 1, startMinute: 1 }, { name: 'edu_timetable_tenant_faculty_day' });
educationTimetableEntrySchema.index({ tenantId: 1, campus: 1, room: 1, dayOfWeek: 1, status: 1 }, { name: 'edu_timetable_tenant_room_day' });
educationTimetableEntrySchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationTimetableEntry', educationTimetableEntrySchema);
