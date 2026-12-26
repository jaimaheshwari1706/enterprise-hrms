const router = require('express').Router();
const employeeController = require('../controllers/employee.controller');
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { upload } = require('../middleware/upload');
const { idParam } = require('../validations/common');
const {
  createEmployeeSchema,
  updateEmployeeSchema,
  updateStatusSchema,
  listEmployeesQuery,
  quickSearchQuery,
  resetEmployeePasswordSchema,
} = require('../validations/employee.validation');

router.use(authenticate);

// List/detail: available to everyone, but scoped per-role inside the
// controller — MANAGER only sees their direct reports, EMPLOYEE gets the
// directory view (no personal fields) for anyone but themselves.
router.get('/', validate.query(listEmployeesQuery), employeeController.listEmployees);
router.get('/next-code', employeeController.getNextEmployeeCode);
router.get('/getemployeecode', employeeController.getNextEmployeeCode);
router.get('/search', validate.query(quickSearchQuery), employeeController.quickSearch);
router.get('/options', employeeController.listEmployeeOptions);
router.get('/stats', employeeController.getEmployeeStats);   // here
router.get('/charts', employeeController.getEmployeeCharts);
router.get('/:id', validate.params(idParam), employeeController.getEmployee);

router.post('/', requireRole('HR_ADMIN', 'SUPER_ADMIN'), validate(createEmployeeSchema), employeeController.createEmployee);
router.put(
  '/:id',
  requireRole('HR_ADMIN', 'SUPER_ADMIN'),
  validate.params(idParam),
  validate(updateEmployeeSchema),
  employeeController.updateEmployee
);
router.patch(
  '/:id/status',
  requireRole('HR_ADMIN', 'SUPER_ADMIN'),
  validate.params(idParam),
  validate(updateStatusSchema),
  employeeController.updateEmployeeStatus
);
router.post('/:id/profile-image', validate.params(idParam), upload.single('profileImage'), employeeController.uploadProfileImage);
router.patch(
  '/:id/restore',
  requireRole('HR_ADMIN', 'SUPER_ADMIN'),
  validate.params(idParam),
  employeeController.restoreEmployee
);
router.delete(
  '/:id',
  requireRole('HR_ADMIN', 'SUPER_ADMIN'),
  validate.params(idParam),
  employeeController.deleteEmployee
);



router.post(
  '/:id/reset-password',
  requireRole('HR_ADMIN', 'SUPER_ADMIN'),
  validate.params(idParam),
  validate(resetEmployeePasswordSchema),
  employeeController.resetEmployeePassword
);

module.exports = router;
