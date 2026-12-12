const router = require('express').Router();
const dashboardController = require('../controllers/dashboard.controller');
const authenticate = require('../middleware/auth');
const requireTenantProduct = require('../middleware/tenantProduct');
const requireRole = require('../middleware/rbac');

router.use(authenticate, requireTenantProduct('HRMS'));

router.get('/hr', requireRole('HR_ADMIN', 'SUPER_ADMIN'), dashboardController.getHRDashboard);
router.get('/manager', requireRole('MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'), dashboardController.getManagerDashboard);
router.get('/employee', dashboardController.getEmployeeDashboard);

module.exports = router;
