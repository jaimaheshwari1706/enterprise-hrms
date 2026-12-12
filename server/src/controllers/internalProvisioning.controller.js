const asyncHandler = require('../utils/asyncHandler');
const { syncOrganization, setOrganizationStatus } = require('../services/orgBuilderProvisioning.service');
const logger = require('../utils/logger');

const sync = asyncHandler(async (req, res) => {
  const result = await syncOrganization(req.body);
  logger.info('OrgBuilder organization snapshot accepted', {
    externalOrgId: req.body.externalOrgId,
    tenantId: result.tenantId,
    status: result.status,
    created: result.created,
  });
  res.status(result.created ? 201 : 200).json({ success: true, message: 'Organization provisioning snapshot synchronized', data: result });
});

const updateStatus = asyncHandler(async (req, res) => {
  const result = await setOrganizationStatus(req.body);
  res.json({ success: true, message: 'Organization status synchronized', data: result });
});

module.exports = { sync, updateStatus };
