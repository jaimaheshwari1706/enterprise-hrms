const { Notification, NotificationPreference } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const { getPagination, buildPaginationMeta } = require('../utils/pagination');
const ApiError = require('../utils/ApiError');

// GET /api/notifications?page=&limit=
const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);

  const filter = { user: req.user._id };
  if (req.query.unreadOnly === 'true') filter.isRead = false;
  if (req.query.type) filter.type = req.query.type;

  const [data, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user._id, isRead: false }),
  ]);

  return ok(res, {
    message: 'Notifications',
    data: { items: data, unreadCount },
    pagination: buildPaginationMeta(page, limit, total),
  });
});

// PATCH /api/notifications/:id/read
const markAsRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { isRead: true },
    { new: true }
  ).lean();
  if (!notification) throw new ApiError(404, 'Notification not found');

  return ok(res, { message: 'Notification marked as read', data: notification });
});

// PATCH /api/notifications/read-all
const markAllAsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
  return ok(res, { message: 'All notifications marked as read' });
});

// GET /api/notifications/preferences
const getPreferences = asyncHandler(async (req, res) => {
  const preference = await NotificationPreference.findOne({ user: req.user._id }).lean();
  return ok(res, {
    message: 'Notification preferences',
    data: preference || {
      emailEnabled: false,
      emailTypes: ['FEES', 'ATTENDANCE', 'EXAM', 'FACILITY'],
      feeRemindersEnabled: true,
      attendanceAlertsEnabled: true,
      lowAttendanceThreshold: 75,
    },
  });
});

// PATCH /api/notifications/preferences
const updatePreferences = asyncHandler(async (req, res) => {
  const preference = await NotificationPreference.findOneAndUpdate(
    { user: req.user._id },
    { $set: req.body },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  return ok(res, { message: 'Notification preferences updated', data: preference });
});

module.exports = { listNotifications, markAsRead, markAllAsRead, getPreferences, updatePreferences };
