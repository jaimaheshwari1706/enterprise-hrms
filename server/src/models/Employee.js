const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema(
  {
    employeeId: { type: String, required: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    dob: { type: Date, default: null },
    gender: { type: String, enum: ['Male', 'Female', 'Other'], default: 'Other' },
    joiningDate: { type: Date, required: true },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    designation: { type: mongoose.Schema.Types.ObjectId, ref: 'Designation', required: true },
    // Self-reference: lets us build reporting hierarchies (used by the
    // manager dashboard + leave approval routing) without a separate table.
    manager: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    employmentType: {
      type: String,
      enum: ['Full-Time', 'Part-Time', 'Contract', 'Intern'],
      default: 'Full-Time',
    },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    // Last working day (UTC day key). Set when the employee is deactivated;
    // used by payroll to pro-rate the final month and to stop generating
    // payroll for months after the exit.
    exitDate: { type: Date, default: null },
    profileImageUrl: { type: String, default: '' },
    address: {
      line1: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      country: { type: String, default: '' },
      zip: { type: String, default: '' },
    },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

// Search (list filter, quick search, global search) uses escaped
// case-insensitive regexes so partial matches work ("jo" → "John"); the
// former $text index matched whole words only and is no longer queried
// anywhere. Existing deployments should drop it manually (see
// docs/DATABASE.md) — Mongoose never removes indexes on its own.

// Query patterns: every MANAGER request scopes by `manager`; list filters
// combine department/designation/status; the options endpoint sorts active
// employees by name.
employeeSchema.index({ tenantId: 1, employeeId: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'employee_tenant_employee_id_unique' });
employeeSchema.index({ tenantId: 1, email: 1 }, { unique: true, partialFilterExpression: { tenantId: { $type: 'objectId' } }, name: 'employee_tenant_email_unique' });
employeeSchema.index({ tenantId: 1, manager: 1, status: 1 }, { name: 'employee_tenant_manager_status' });
employeeSchema.index({ tenantId: 1, department: 1, status: 1 }, { name: 'employee_tenant_department_status' });
employeeSchema.index({ tenantId: 1, designation: 1 }, { name: 'employee_tenant_designation' });
employeeSchema.index({ tenantId: 1, status: 1, firstName: 1, lastName: 1 }, { name: 'employee_tenant_status_name' });
employeeSchema.index({ tenantId: 1, joiningDate: -1 }, { name: 'employee_tenant_joining_date' });
employeeSchema.index({ tenantId: 1, user: 1 }, { name: 'employee_tenant_user' });

employeeSchema.plugin(require('./plugins/tenantScoped'));

employeeSchema.virtual('fullName').get(function fullName() {
  return `${this.firstName} ${this.lastName}`;
});
employeeSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Employee', employeeSchema);
