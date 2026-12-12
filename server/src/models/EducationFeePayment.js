const mongoose = require('mongoose');
const educationFeePaymentSchema = new mongoose.Schema({
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'EducationFeeInvoice', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  amount: { type: Number, required: true, min: 0.01 },
  method: { type: String, enum: ['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'CARD', 'OTHER', 'RAZORPAY'], required: true },
  reference: { type: String, trim: true, maxlength: 100, default: '' },
  receivedAt: { type: Date, required: true, default: Date.now },
  receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false, default: null },
  notes: { type: String, trim: true, maxlength: 500, default: '' },
}, { timestamps: true });
educationFeePaymentSchema.index({ tenantId: 1, invoice: 1, receivedAt: -1 }, { name: 'education_fee_payment_invoice_date' });
educationFeePaymentSchema.plugin(require('./plugins/tenantScoped'));
module.exports = mongoose.model('EducationFeePayment', educationFeePaymentSchema);
