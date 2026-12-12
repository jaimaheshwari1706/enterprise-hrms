const { Notification, NotificationPreference, User } = require('../models');
const { sendMail } = require('./emailService');
const env = require('../config/env');
const logger = require('../utils/logger');

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

async function deliverEmail(notification, userId) {
  // Claim the pending delivery atomically. Duplicate job invocations or
  // request retries cannot send the same email twice from this notification.
  const claimed = await Notification.findOneAndUpdate(
    { _id: notification._id, emailStatus: 'PENDING' },
    { $set: { emailStatus: 'SENDING' } },
    { new: true }
  );
  if (!claimed) return;
  try {
    if (!env.email.enabled) {
      await Notification.updateOne({ _id: claimed._id }, { $set: { emailStatus: 'SKIPPED', emailError: 'SMTP email delivery is not configured' } });
      return;
    }
    const preference = await NotificationPreference.findOne({ user: userId }).lean();
    if (!preference?.emailEnabled || !(preference.emailTypes || []).includes(claimed.type)) {
      await Notification.updateOne({ _id: claimed._id }, { $set: { emailStatus: 'SKIPPED', emailError: 'Recipient email preference is disabled for this category' } });
      return;
    }
    const user = await User.findById(userId).select('email isActive').lean();
    if (!user?.isActive || !user.email) throw new Error('Recipient has no active login email');
    const title = escapeHtml(claimed.title);
    const message = escapeHtml(claimed.message);
    await sendMail({
      to: user.email,
      subject: claimed.title,
      text: claimed.message,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.5"><h2>${title}</h2><p>${message}</p>${claimed.link ? `<p><a href="${escapeHtml(/^https?:\/\//i.test(claimed.link) ? claimed.link : `${env.clientUrl.replace(/\/$/, '')}${claimed.link.startsWith('/') ? claimed.link : `/${claimed.link}`}`)}">Open institution portal</a></p>` : ''}</div>`,
    });
    await Notification.updateOne({ _id: claimed._id }, { $set: { emailStatus: 'SENT', emailSentAt: new Date(), emailError: '' } });
  } catch (err) {
    logger.warn('Notification email delivery failed', { notificationId: String(claimed._id), error: err });
    await Notification.updateOne(
      { _id: claimed._id },
      { $set: { emailStatus: 'FAILED', emailError: String(err.message || 'Delivery failed').slice(0, 300) } }
    );
  }
}

// Tenant-scoped in-app notification plus optional email delivery. Call this
// inside the authenticated tenant context or a runWithTenant worker context.
async function processPendingNotificationEmails(limit = 100) {
  const pending = await Notification.find({ emailStatus: 'PENDING' })
    .sort({ createdAt: 1 }).limit(Math.max(1, Math.min(Number(limit) || 100, 500))).select('_id user').lean();
  let processed = 0;
  for (const item of pending) {
    await deliverEmail(item, item.user);
    processed += 1;
  }
  return { processed };
}

async function notify({ user, title, message, type = 'GENERAL', link = '', dedupeKey = '' }) {
  if (!user) return null;
  try {
    const preference = await NotificationPreference.findOne({ user }).lean();
    const emailEnabled = Boolean(preference?.emailEnabled && (preference.emailTypes || []).includes(type));
    let notification;
    try {
      notification = await Notification.create({
        user, title, message, type, link, dedupeKey,
        emailStatus: emailEnabled ? 'PENDING' : 'NONE',
      });
    } catch (err) {
      if (err.code !== 11000 || !dedupeKey) throw err;
      notification = await Notification.findOne({ user, dedupeKey });
    }
    if (notification && emailEnabled && notification.emailStatus === 'PENDING') {
      await deliverEmail(notification, user);
    }
    return notification;
  } catch (err) {
    logger.error('Failed to create notification', { type, user: String(user), error: err });
    return null;
  }
}

module.exports = { notify, deliverEmail, processPendingNotificationEmails };
