const mongoose = require('mongoose');

const attendanceCorrectionRequestSchema = new mongoose.Schema({
  record: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationAttendanceRecord', required: true },
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationAttendanceSession', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  currentStatus: { type: String, enum: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY'], required: true },
  requestedStatus: { type: String, enum: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY'], required: true },
  reason: { type: String, trim: true, minlength: 5, maxlength: 500, required: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requesterRole: { type: String, enum: ['STUDENT', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'HOD', 'ADMIN'], required: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  reviewNote: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });

attendanceCorrectionRequestSchema.index({ tenantId: 1, record: 1, status: 1 }, {
  unique: true, partialFilterExpression: { status: 'PENDING' }, name: 'edu_attendance_one_pending_correction_per_record',
});
attendanceCorrectionRequestSchema.index({ tenantId: 1, status: 1, createdAt: -1 }, { name: 'edu_attendance_correction_queue' });
attendanceCorrectionRequestSchema.index({ tenantId: 1, student: 1, createdAt: -1 }, { name: 'edu_attendance_correction_student' });
attendanceCorrectionRequestSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('AttendanceCorrectionRequest', attendanceCorrectionRequestSchema);
