const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: {
      type: String,
      enum: ['LEAVE', 'EMPLOYEE', 'PAYROLL', 'GENERAL', 'EDUCATION', 'FEES', 'ATTENDANCE', 'EXAM', 'FACILITY'],
      default: 'GENERAL',
    },
    isRead: { type: Boolean, default: false },
    link: { type: String, default: '' },
    dedupeKey: { type: String, trim: true, maxlength: 180, default: '' },
    emailStatus: { type: String, enum: ['NONE', 'PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED'], default: 'NONE' },
    emailSentAt: { type: Date, default: null },
    emailError: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

// Feed (newest first) and unread badge count are the only two queries.
notificationSchema.index({ tenantId: 1, user: 1, createdAt: -1 }, { name: 'notification_tenant_user_created' });
notificationSchema.index({ tenantId: 1, user: 1, isRead: 1 }, { name: 'notification_tenant_user_read' });
notificationSchema.index({ tenantId: 1, user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string', $gt: '' } }, name: 'notification_tenant_user_dedupe_unique' });
// In-app notifications are ephemeral: MongoDB purges them after 180 days so
// the collection doesn't grow by every leave/payroll event forever. The
// audit log (not this collection) is the permanent record.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

notificationSchema.plugin(require('./plugins/tenantScoped'));

module.exports = mongoose.model('Notification', notificationSchema);
