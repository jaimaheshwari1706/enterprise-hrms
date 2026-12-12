const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema({
  line1: { type: String, trim: true, maxlength: 160, default: '' },
  city: { type: String, trim: true, maxlength: 80, default: '' },
  state: { type: String, trim: true, maxlength: 80, default: '' },
  country: { type: String, trim: true, maxlength: 80, default: 'India' },
  postalCode: { type: String, trim: true, maxlength: 20, default: '' },
}, { _id: false });

const campusSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
  code: { type: String, required: true, trim: true, uppercase: true, minlength: 2, maxlength: 24 },
  campusType: { type: String, enum: ['MAIN', 'BRANCH'], default: 'MAIN' },
  address: { type: addressSchema, default: () => ({}) },
  email: { type: String, trim: true, lowercase: true, maxlength: 160, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' },
}, { timestamps: true });

campusSchema.index({ tenantId: 1, code: 1 }, { unique: true, name: 'campus_tenant_code_unique' });
campusSchema.index({ tenantId: 1, status: 1, name: 1 }, { name: 'campus_tenant_status_name' });
campusSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Campus', campusSchema);
