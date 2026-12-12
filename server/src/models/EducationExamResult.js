const mongoose = require('mongoose');
const educationExamResultSchema = new mongoose.Schema({
  exam: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationExam', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  marksObtained: { type: Number, required: true, min: 0 },
  grade: { type: String, trim: true, maxlength: 10, default: '' },
  remarks: { type: String, trim: true, maxlength: 500, default: '' },
  enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
educationExamResultSchema.index({ tenantId: 1, exam: 1, student: 1 }, { unique: true, name: 'education_exam_student_result_unique' });
educationExamResultSchema.index({ tenantId: 1, student: 1, createdAt: -1 }, { name: 'education_exam_student_results' });
educationExamResultSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationExamResult', educationExamResultSchema);
