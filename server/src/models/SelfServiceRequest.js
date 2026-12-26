const mongoose = require('mongoose');

const selfServiceRequestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    type: {
      type: String,
      enum: ['Profile', 'Attendance', 'Document', 'Expense', 'Review', 'Asset', 'Resignation'],
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Cancelled'],
      default: 'Pending',
    },
    reviewNote: { type: String, default: '', trim: true, maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

selfServiceRequestSchema.index({ user: 1, type: 1, createdAt: -1 });
selfServiceRequestSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('SelfServiceRequest', selfServiceRequestSchema);
