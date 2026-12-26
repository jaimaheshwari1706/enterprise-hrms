const router = require('express').Router();
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { createEmployeeSchema } = require('../validations/employee.validation');
const departmentController = require('../controllers/department.controller');
const designationController = require('../controllers/designation.controller');
const shiftController = require('../controllers/shift.controller');
const employeeController = require('../controllers/employee.controller');

router.use('/auth', require('./auth.routes'));
router.use('/organization', require('./organization.routes'));
router.use('/departments', require('./department.routes'));
router.use('/designations', require('./designation.routes'));
router.use('/employees', require('./employee.routes'));
router.use('/shifts', require('./shift.routes'));
router.use('/attendance', require('./attendance.routes'));
router.use('/leaves', require('./leave.routes'));
router.use('/payroll', require('./payroll.routes'));
router.use('/dashboard', require('./dashboard.routes'));
router.use('/notifications', require('./notification.routes'));
router.use('/audit-logs', require('./auditLog.routes'));
router.use('/profile', require('./profile.routes'));
router.use('/self-service', require('./selfService.routes'));
router.use('/export', require('./export.routes'));
router.use('/search', require('./search.routes'));

// Direct API alias endpoints matching user specification
router.get('/getalldepartment', authenticate, departmentController.getAllDepartment);
router.get('/getalldesignation', authenticate, designationController.getAllDesignation);
router.get('/getallshift', authenticate, shiftController.getAllShift);
router.get('/getemployeecode', authenticate, employeeController.getNextEmployeeCode);
router.post(
  '/addemployee',
  authenticate,
  requireRole('HR_ADMIN', 'SUPER_ADMIN'),
  validate(createEmployeeSchema),
  employeeController.createEmployee
);

module.exports = router;
