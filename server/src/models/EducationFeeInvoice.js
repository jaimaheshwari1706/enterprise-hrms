const mongoose = require('mongoose');
const feeLineSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  amount: { type: Number, required: true, min: 0 },
}, { _id: false });
const educationFeeInvoiceSchema = new mongoose.Schema({
  invoiceNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  academicYear: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  lines: { type: [feeLineSchema], required: true, validate: (v) => v.length > 0 },
  totalAmount: { type: Number, required: true, min: 0 },
  paidAmount: { type: Number, min: 0, default: 0 },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['UNPAID', 'PARTIAL', 'PAID', 'VOID'], default: 'UNPAID' },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
educationFeeInvoiceSchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true, name: 'education_fee_invoice_number_unique' });
educationFeeInvoiceSchema.index({ tenantId: 1, student: 1, academicYear: 1, status: 1 }, { name: 'education_fee_student_year_status' });
educationFeeInvoiceSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationFeeInvoice', educationFeeInvoiceSchema);
