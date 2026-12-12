const { z } = require('zod');
const { pageQuery } = require('./common');

const notificationTypes = ['LEAVE', 'EMPLOYEE', 'PAYROLL', 'GENERAL', 'EDUCATION', 'FEES', 'ATTENDANCE', 'EXAM', 'FACILITY'];
const listNotificationsQuery = z.object({
  ...pageQuery,
  unreadOnly: z.enum(['true', 'false']).optional(),
  type: z.enum(notificationTypes).optional(),
});
const notificationPreferenceUpdate = z.object({
  emailEnabled: z.boolean().optional(),
  emailTypes: z.array(z.enum(notificationTypes)).max(notificationTypes.length).optional(),
  feeRemindersEnabled: z.boolean().optional(),
  attendanceAlertsEnabled: z.boolean().optional(),
  lowAttendanceThreshold: z.coerce.number().min(1).max(100).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one preference is required');

module.exports = { listNotificationsQuery, notificationPreferenceUpdate };
