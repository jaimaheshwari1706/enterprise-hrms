const { notificationPreferenceUpdate, listNotificationsQuery } = require('../../src/validations/notification.validation');

describe('Phase 9 notification preference validation', () => {
  it('accepts email category and alert preferences', () => {
    expect(notificationPreferenceUpdate.safeParse({
      emailEnabled: true,
      emailTypes: ['FEES', 'ATTENDANCE'],
      feeRemindersEnabled: false,
      attendanceAlertsEnabled: true,
      lowAttendanceThreshold: 80,
    }).success).toBe(true);
  });

  it('rejects unsupported channels/categories and out-of-range thresholds', () => {
    expect(notificationPreferenceUpdate.safeParse({ emailTypes: ['SMS'] }).success).toBe(false);
    expect(notificationPreferenceUpdate.safeParse({ lowAttendanceThreshold: 110 }).success).toBe(false);
  });

  it('supports filtering the feed by notification type', () => {
    expect(listNotificationsQuery.safeParse({ page: '1', limit: '20', type: 'FEES' }).success).toBe(true);
    expect(listNotificationsQuery.safeParse({ type: 'UNKNOWN' }).success).toBe(false);
  });
});
