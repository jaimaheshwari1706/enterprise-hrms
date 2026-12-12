const mongoose = require('mongoose');

const guardianSchema = new mongoose.Schema({
  name: { type: String, trim: true, maxlength: 120, default: '' },
  relationship: { type: String, enum: ['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER'], default: 'GUARDIAN' },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
}, { _id: false });

const addressSchema = new mongoose.Schema({
  line1: { type: String, trim: true, maxlength: 160, default: '' },
  city: { type: String, trim: true, maxlength: 80, default: '' },
  state: { type: String, trim: true, maxlength: 80, default: '' },
  country: { type: String, trim: true, maxlength: 80, default: 'India' },
  postalCode: { type: String, trim: true, maxlength: 20, default: '' },
}, { _id: false });

const studentSchema = new mongoose.Schema({
  admissionNo: { type: String, required: true, trim: true, uppercase: true, minlength: 1, maxlength: 40 },
  firstName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
  lastName: { type: String, trim: true, maxlength: 80, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  dateOfBirth: { type: Date, default: null },
  gender: { type: String, enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'], default: 'PREFER_NOT_TO_SAY' },
  admissionDate: { type: Date, required: true },
  campus: { type: mongoose.Schema.Types.ObjectId, ref: 'Campus', required: true },
  guardian: { type: guardianSchema, default: () => ({}) },
  address: { type: addressSchema, default: () => ({}) },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE', 'GRADUATED', 'TRANSFERRED', 'SUSPENDED'], default: 'ACTIVE' },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
}, { timestamps: true });

studentSchema.index({ tenantId: 1, admissionNo: 1 }, { unique: true, name: 'student_tenant_admission_no_unique' });
studentSchema.index({ tenantId: 1, campus: 1, status: 1, lastName: 1, firstName: 1 }, { name: 'student_tenant_campus_status_name' });
studentSchema.index({ tenantId: 1, status: 1, createdAt: -1 }, { name: 'student_tenant_status_created' });
studentSchema.plugin(require('./plugins/tenantScoped'));
studentSchema.virtual('fullName').get(function fullName() { return [this.firstName, this.lastName].filter(Boolean).join(' '); });
studentSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Student', studentSchema);
