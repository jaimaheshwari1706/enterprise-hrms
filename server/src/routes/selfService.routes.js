const router = require('express').Router();
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { idParam } = require('../validations/common');
const selfServiceController = require('../controllers/selfService.controller');

router.use(authenticate);

// Personal Self-Service endpoints (always scoped to req.user)
router.get('/requests', selfServiceController.listMyRequests);
router.post('/requests', selfServiceController.createRequest);
router.patch('/requests/:id/cancel', validate.params(idParam), selfServiceController.cancelMyRequest);

router.get('/attendance-dashboard', selfServiceController.getAttendanceDashboard);
router.get('/leave-dashboard', selfServiceController.getLeaveDashboard);
router.get('/performance', selfServiceController.getPerformanceDashboard);
router.get('/my-approvals', selfServiceController.getMyApprovalHistory);

// Administrative Approval Inbox (kept separate from personal history)
router.get(
  '/approvals',
  requireRole('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'),
  selfServiceController.listAllRequests
);
router.patch(
  '/requests/:id/decide',
  requireRole('HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'),
  validate.params(idParam),
  selfServiceController.decideRequest
);

module.exports = router;
