const router = require('express').Router();
const exportController = require('../controllers/export.controller');
const authenticate = require('../middleware/auth');
const requireTenantProduct = require('../middleware/tenantProduct');
const requireRole = require('../middleware/rbac');

router.use(authenticate, requireTenantProduct('HRMS'), requireRole('HR_ADMIN', 'SUPER_ADMIN'));

router.get('/employees.xlsx', exportController.exportEmployees);
router.get('/attendance.xlsx', exportController.exportAttendance);
router.get('/leaves.xlsx', exportController.exportLeaves);
router.get('/payroll.xlsx', exportController.exportPayroll);

module.exports = router;
