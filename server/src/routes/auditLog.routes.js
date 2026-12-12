const router = require('express').Router();
const auditLogController = require('../controllers/auditLog.controller');
const authenticate = require('../middleware/auth');
const requireTenantProduct = require('../middleware/tenantProduct');
const requireRole = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { listAuditLogsQuery } = require('../validations/auditLog.validation');

router.use(authenticate, requireTenantProduct('HRMS'), requireRole('HR_ADMIN', 'SUPER_ADMIN'));

router.get('/', validate.query(listAuditLogsQuery), auditLogController.listAuditLogs);
router.get('/actions', auditLogController.listDistinctActions);

module.exports = router;
