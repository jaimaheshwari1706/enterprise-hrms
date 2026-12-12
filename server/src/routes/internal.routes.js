const router = require('express').Router();
const validate = require('../middleware/validate');
const serviceAuth = require('../middleware/orgBuilderServiceAuth');
const controller = require('../controllers/internalProvisioning.controller');
const { syncOrganizationSchema, syncOrganizationStatusSchema } = require('../validations/orgBuilderProvisioning.validation');

router.use('/orgbuilder', serviceAuth);
router.post('/orgbuilder/organizations/sync', validate(syncOrganizationSchema), controller.sync);
router.post('/orgbuilder/organizations/status', validate(syncOrganizationStatusSchema), controller.updateStatus);

module.exports = router;
