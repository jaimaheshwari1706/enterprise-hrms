const router = require('express').Router();
const shiftController = require('../controllers/shift.controller');
const authenticate = require('../middleware/auth');

router.use(authenticate);

router.get('/getallshift', shiftController.getAllShift);
router.get('/all', shiftController.getAllShift);
router.get('/', shiftController.listShifts);

module.exports = router;
