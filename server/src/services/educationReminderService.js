const crypto = require('node:crypto');
const mongoose = require('mongoose');
const {
  Tenant, EducationReminderRun, EducationFeeInvoice, EducationAttendanceSession,
  EducationAttendanceRecord, GuardianStudentLink, TenantMembership, NotificationPreference,
} = require('../models');
const { runWithTenant, getTenantId } = require('../utils/tenantScope');
const { notify, processPendingNotificationEmails } = require('./notificationService');
const logger = require('../utils/logger');

const WORKER_KEY = 'notifications-education-reminders-v1';
const LOCK_MS = 20 * 60 * 1000;
const MAX_STUDENTS_PER_SWEEP = 2500;
const dayKey = (date) => date.toISOString().slice(0, 10).replace(/-/g, '');
function weekKey(date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  return `${day.getUTCFullYear()}W${String(Math.ceil((((day - yearStart) / 86400000) + 1) / 7)).padStart(2, '0')}`;
}

async function acquireSweepLease() {
  const now = new Date();
  const owner = crypto.randomUUID();
  try {
    const lock = await EducationReminderRun.findOneAndUpdate(
      { key: WORKER_KEY, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
      { $set: { owner, lockedUntil: new Date(now.getTime() + LOCK_MS) } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    return lock ? { lock, owner } : null;
  } catch (error) {
    // Another API instance may have inserted/claimed the unique tenant+key
    // lease first. Duplicate-key here means skip this tenant, not fail worker.
    if (error.code === 11000) return null;
    throw error;
  }
}

async function recipientUsers(studentId) {
  const [linkedParents, studentUsers] = await Promise.all([
    GuardianStudentLink.find({ student: studentId, status: 'ACTIVE' }).distinct('parentUser'),
    TenantMembership.find({ tenant: getTenantId(), student: studentId, role: 'STUDENT', status: 'ACTIVE' }).distinct('user'),
  ]);
  const parentUsers = linkedParents.length
    ? await TenantMembership.find({ tenant: getTenantId(), user: { $in: linkedParents }, role: 'PARENT', status: 'ACTIVE' }).distinct('user')
    : [];
  return [...new Set([...parentUsers, ...studentUsers].map(String))].map((id) => new mongoose.Types.ObjectId(id));
}

async function sendFeeReminders(cursor = null) {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dueWindow = new Date(today.getTime() + 3 * 86400000);
  const invoices = await EducationFeeInvoice.find({
    status: { $in: ['UNPAID', 'PARTIAL'] },
    dueDate: { $gte: new Date(today.getTime() - 365 * 86400000), $lte: new Date(dueWindow.getTime() + 86400000 - 1) },
    ...(cursor ? { _id: { $gt: cursor } } : {}),
  }).sort({ _id: 1 }).limit(1000).lean();

  let reminders = 0;
  for (const invoice of invoices) {
    const dueDate = new Date(invoice.dueDate);
    const overdue = dueDate < today;
    const recipients = await recipientUsers(invoice.student);
    if (!recipients.length) continue;
    const balance = Math.max(0, Math.round((invoice.totalAmount - invoice.paidAmount) * 100) / 100);
    const dedupePeriod = overdue ? weekKey(now) : dayKey(dueDate);
    for (const user of recipients) {
      const preference = await NotificationPreference.findOne({ user }).select('feeRemindersEnabled').lean();
      if (preference?.feeRemindersEnabled === false) continue;
      await notify({
        user,
        type: 'FEES',
        title: overdue ? 'Fee payment overdue' : 'Upcoming fee due date',
        message: overdue
          ? `Invoice ${invoice.invoiceNumber} has an outstanding balance of ₹${balance.toFixed(2)} and is overdue.`
          : `Invoice ${invoice.invoiceNumber} has an outstanding balance of ₹${balance.toFixed(2)} due on ${dueDate.toISOString().slice(0, 10)}.`,
        link: '/education/finance',
        dedupeKey: `fee:${invoice._id}:${overdue ? `overdue:${dedupePeriod}` : `due:${dedupePeriod}`}`,
      });
      reminders += 1;
    }
  }
  return { reminders, lastCursor: invoices.length ? invoices[invoices.length - 1]._id : null, hasMore: invoices.length === 1000 };
}

async function sendLowAttendanceAlerts(cursor = null) {
  const now = new Date();
  const fromDate = new Date(now.getTime() - 30 * 86400000);
  const sessions = await EducationAttendanceSession.find({ status: 'PUBLISHED', sessionDate: { $gte: fromDate, $lte: now } }).select('_id').lean();
  if (!sessions.length) return { alerts: 0, lastCursor: null, hasMore: false };
  const sessionIds = sessions.map((item) => item._id);
  const aggregates = await EducationAttendanceRecord.aggregate([
    { $match: { session: { $in: sessionIds } } },
    { $group: {
      _id: '$student',
      total: { $sum: { $cond: [{ $in: ['$status', ['EXCUSED', 'MEDICAL']] }, 0, 1] } },
      attended: { $sum: { $cond: [{ $in: ['$status', ['PRESENT', 'LATE', 'ON_DUTY']] }, 1, 0] } },
    } },
    { $match: { total: { $gt: 0 }, ...(cursor ? { _id: { $gt: cursor } } : {}) } },
    { $sort: { _id: 1 } },
    { $limit: MAX_STUDENTS_PER_SWEEP },
  ]);
  const week = weekKey(new Date());
  let alerts = 0;
  for (const row of aggregates) {
    const percentage = Math.round((row.attended / row.total) * 1000) / 10;
    const recipients = await recipientUsers(row._id);
    if (!recipients.length) continue;
    const preferences = await NotificationPreference.find({ user: { $in: recipients } }).select('user attendanceAlertsEnabled lowAttendanceThreshold').lean();
    const preferenceByUser = new Map(preferences.map((pref) => [String(pref.user), pref]));
    for (const user of recipients) {
      const preference = preferenceByUser.get(String(user));
      const threshold = Number(preference?.lowAttendanceThreshold || 75);
      if (preference?.attendanceAlertsEnabled === false || percentage >= threshold) continue;
      await notify({
        user,
        type: 'ATTENDANCE',
        title: 'Low attendance alert',
        message: `Attendance is ${percentage.toFixed(1)}%, below the institution alert threshold of ${threshold}%. Please review the published attendance record.`,
        link: '/education/attendance',
        dedupeKey: `attendance:${row._id}:${week}`,
      });
      alerts += 1;
    }
  }
  return { alerts, lastCursor: aggregates.length ? aggregates[aggregates.length - 1]._id : null, hasMore: aggregates.length === MAX_STUDENTS_PER_SWEEP };
}

async function processTenant(tenantId, { includeEducationReminders = false } = {}) {
  return runWithTenant(tenantId, async () => {
    const lease = await acquireSweepLease();
    if (!lease) return { skipped: true };
    const heartbeat = setInterval(() => {
      EducationReminderRun.updateOne(
        { _id: lease.lock._id, owner: lease.owner },
        { $set: { lockedUntil: new Date(Date.now() + LOCK_MS) } }
      ).catch((error) => logger.warn('Education reminder lease heartbeat failed', { error }));
    }, 5 * 60 * 1000);
    heartbeat.unref?.();
    try {
      // Recover interrupted SMTP attempts; mail delivery is at-least-once across
      // process crashes (the provider may have accepted a message before our
      // completion write), while notification and fee ledger records remain deduplicated.
      const staleSending = new Date(Date.now() - 15 * 60 * 1000);
      const { Notification } = require('../models');
      await Notification.updateMany({ emailStatus: 'SENDING', updatedAt: { $lt: staleSending } }, { $set: { emailStatus: 'PENDING' } });
      // Resume email notifications left pending after a worker/process crash.
      // deliverEmail uses an atomic PENDING -> SENDING claim across replicas.
      await processPendingNotificationEmails(100);
      const [feeBatch, attendanceBatch] = includeEducationReminders
        ? await Promise.all([
          sendFeeReminders(lease.lock.feeInvoiceCursor),
          sendLowAttendanceAlerts(lease.lock.attendanceCursor),
        ])
        : [
          { reminders: 0, lastCursor: null, hasMore: false },
          { alerts: 0, lastCursor: null, hasMore: false },
        ];
      await EducationReminderRun.updateOne(
        { _id: lease.lock._id, owner: lease.owner },
        { $set: {
          lockedUntil: null, owner: '', lastCompletedAt: new Date(),
          feeInvoiceCursor: feeBatch.hasMore ? feeBatch.lastCursor : null,
          attendanceCursor: attendanceBatch.hasMore ? attendanceBatch.lastCursor : null,
        } }
      );
      clearInterval(heartbeat);
      return { feeReminders: feeBatch.reminders, attendanceAlerts: attendanceBatch.alerts, feeBatchHasMore: feeBatch.hasMore, attendanceBatchHasMore: attendanceBatch.hasMore };
    } catch (error) {
      clearInterval(heartbeat);
      await EducationReminderRun.updateOne(
        { _id: lease.lock._id, owner: lease.owner },
        { $set: { lockedUntil: null, owner: '' } }
      ).catch(() => {});
      throw error;
    }
  });
}

async function runEducationReminderSweep() {
  // Drain preference-aware email notifications for every active tenant.
  // Fee and attendance reminders are only run for Education tenants.
  const tenants = await Tenant.find({ status: 'ACTIVE' }).select('_id type products').lean();
  const results = [];
  for (const tenant of tenants) {
    try {
      const result = await processTenant(tenant._id, {
        includeEducationReminders: ['SCHOOL', 'COLLEGE'].includes(tenant.type) && tenant.products?.includes('EDUCATION'),
      });
      results.push({ tenantId: String(tenant._id), ...result });
    } catch (error) {
      logger.error('Education reminder sweep failed for tenant', { tenantId: String(tenant._id), error });
      results.push({ tenantId: String(tenant._id), error: error.message });
    }
  }
  logger.info('Education reminder sweep completed', { tenants: tenants.length, results });
  return results;
}

function startEducationReminderScheduler() {
  let stopped = false;
  const run = () => {
    if (stopped) return;
    runEducationReminderSweep().catch((error) => logger.error('Education reminder worker failed', { error }));
  };
  const initial = setTimeout(run, 90 * 1000);
  const interval = setInterval(run, 6 * 60 * 60 * 1000);
  initial.unref?.();
  interval.unref?.();
  return () => { stopped = true; clearTimeout(initial); clearInterval(interval); };
}

module.exports = { runEducationReminderSweep, startEducationReminderScheduler };
