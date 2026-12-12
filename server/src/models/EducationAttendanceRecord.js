const mongoose = require('mongoose');

const educationAttendanceRecordSchema = new mongoose.Schema({
  session: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationAttendanceSession', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', required: true },
  status: { type: String, enum: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY'], required: true },
  method: { type: String, enum: ['ID_CARD_QR', 'DYNAMIC_QR', 'MANUAL', 'SESSION_CLOSE'], required: true },
  markedAt: { type: Date, required: true, default: Date.now },
  markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  markedByFaculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', default: null },
  remarks: { type: String, trim: true, maxlength: 500, default: '' },
  correction: { correctedAt: Date, correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, previousStatus: String, reason: String },
}, { timestamps: true });

educationAttendanceRecordSchema.index({ tenantId: 1, session: 1, student: 1 }, { unique: true, name: 'education_attendance_session_student_unique' });
educationAttendanceRecordSchema.index({ tenantId: 1, student: 1, markedAt: -1 }, { name: 'education_attendance_student_history' });
educationAttendanceRecordSchema.index({ tenantId: 1, session: 1, status: 1 }, { name: 'education_attendance_session_status' });
educationAttendanceRecordSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationAttendanceRecord', educationAttendanceRecordSchema);
