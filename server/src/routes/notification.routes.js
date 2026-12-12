const router = require('express').Router();
const notificationController = require('../controllers/notification.controller');
const authenticate = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParam } = require('../validations/common');
const { listNotificationsQuery, notificationPreferenceUpdate } = require('../validations/notification.validation');

// Authenticated tenant members from HRMS and Education can use the same feed.
router.use(authenticate);

router.get('/', validate.query(listNotificationsQuery), notificationController.listNotifications);
router.get('/preferences', notificationController.getPreferences);
router.patch('/preferences', validate(notificationPreferenceUpdate), notificationController.updatePreferences);
// Static path must be registered before the `/:id/read` matcher.
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', validate.params(idParam), notificationController.markAsRead);

module.exports = router;
