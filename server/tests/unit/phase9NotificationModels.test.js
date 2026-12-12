const mongoose = require('mongoose');
const { Notification, NotificationPreference, EducationReminderRun } = require('../../src/models');

const oid = () => new mongoose.Types.ObjectId();
function indexNamed(Model, name) {
  return Model.schema.indexes().find(([, options]) => options.name === name);
}

describe('Phase 9 notification models', () => {
  it('keeps in-app notifications tenant/user scoped and deduplicates events', () => {
    const notification = new Notification({ user: oid(), title: 'Fee due', message: 'Payment due', type: 'FEES', dedupeKey: 'fee:inv-1:due:20261130' });
    expect(notification.validateSync()).toBeUndefined();
    expect(indexNamed(Notification, 'notification_tenant_user_dedupe_unique')[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { dedupeKey: { $type: 'string', $gt: '' } },
    });
  });

  it('defaults notification email to opt-in and supports attendance thresholds', () => {
    const preference = new NotificationPreference({ user: oid() });
    expect(preference.emailEnabled).toBe(false);
    expect(preference.feeRemindersEnabled).toBe(true);
    expect(preference.attendanceAlertsEnabled).toBe(true);
    expect(preference.lowAttendanceThreshold).toBe(75);
    expect(preference.validateSync()).toBeUndefined();
    expect(indexNamed(NotificationPreference, 'notification_preference_tenant_user_unique')[1].unique).toBe(true);
  });

  it('rejects out-of-range attendance alert threshold', () => {
    const preference = new NotificationPreference({ user: oid(), lowAttendanceThreshold: 120 });
    expect(preference.validateSync().errors.lowAttendanceThreshold).toBeDefined();
  });

  it('provides a unique tenant-scoped reminder worker lease', () => {
    const run = new EducationReminderRun({ key: 'education-reminders-v1' });
    expect(run.validateSync()).toBeUndefined();
    const index = indexNamed(EducationReminderRun, 'education_reminder_run_tenant_key_unique');
    expect(index[0]).toEqual({ tenantId: 1, key: 1 });
    expect(index[1].unique).toBe(true);
  });
});
