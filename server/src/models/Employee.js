const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema(
  {
    employeeId: { type: String, required: true, unique: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    middleName: { type: String, default: '', trim: true },
    lastName: { type: String, required: true, trim: true },
    displayName: { type: String, default: '', trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    personalEmail: { type: String, default: '', lowercase: true, trim: true },
    phone: { type: String, default: '' },
    alternatePhone: { type: String, default: '' },
    dob: { type: Date, default: null },
    gender: { type: String, enum: ['Male', 'Female', 'Other'], default: 'Other' },
    maritalStatus: { type: String, default: '', trim: true },
    bloodGroup: { type: String, default: '', trim: true },
    emergencyContact: { name: String, relationship: String, phone: String },

    // Job
    joiningDate: { type: Date, required: true },
    confirmationDate: { type: Date, default: null },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
    designation: { type: mongoose.Schema.Types.ObjectId, ref: 'Designation', required: true },
    secondaryJobTitle: { type: mongoose.Schema.Types.ObjectId, ref: 'Designation', default: null },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    dottedLineManager: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    employmentType: {
      type: String,
      enum: ['Full-Time', 'Part-Time', 'Contract', 'Intern'],
      default: 'Full-Time',
    },
    workerType: String,
    timeType: String,
    legalEntity: String,
    businessUnit: String,
    location: String,
    costCenter: String,
    probationPolicy: String,
    noticePeriod: String,
    workMode: String,
    loginRole: String,
    inviteToLogin: Boolean,
    onboardingFlow: String,
    leavePlan: String,
    shift: { type: String, default: 'Trial Shift' },
    weeklyOff: [String],
    holidayList: String,
    attendanceCaptureScheme: String,
    attendancePenalisationPolicy: String,
    attendanceNumber: String,
    expensePolicy: String,
    overtimePolicy: String,


    compensation: { type: mongoose.Schema.Types.Mixed, select: false },

    status: { type: String, enum: ['active', 'inactive', 'notice'], default: 'active' },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },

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


employeeSchema.index({ manager: 1, status: 1 });
employeeSchema.index({ department: 1, status: 1 });
employeeSchema.index({ designation: 1 });
employeeSchema.index({ status: 1, firstName: 1, lastName: 1 });
employeeSchema.index({ joiningDate: -1 });

employeeSchema.virtual('fullName').get(function fullName() {
  return `${this.firstName} ${this.lastName}`;
});
employeeSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Employee', employeeSchema);