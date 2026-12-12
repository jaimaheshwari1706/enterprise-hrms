// Tenant-specific working calendar cache. The old process-wide singleton
// could return one company's holidays/payroll policy to another company.
const { Organization } = require('../models');
const { buildCalendar } = require('../utils/workingDays');
const { getTenantId, runWithTenant } = require('../utils/tenantScope');

const CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const cacheByTenant = new Map();

async function loadOrganization(tenantId) {
  return runWithTenant(tenantId, () => Organization.findOne({ tenantId }).lean());
}

async function getWorkingCalendar(explicitTenantId = null) {
  const tenantId = explicitTenantId || getTenantId();
  if (!tenantId) throw new Error('Tenant context is required to load the working calendar');
  const key = String(tenantId);
  const cached = cacheByTenant.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const org = (await loadOrganization(tenantId)) || {};
  const value = {
    calendar: buildCalendar(org),
    payrollPolicy: {
      proRataBasis: org.payrollPolicy?.proRataBasis || 'none',
      deductUnpaidLeave: Boolean(org.payrollPolicy?.deductUnpaidLeave),
    },
    timezone: org.timezone || null,
  };
  if (cacheByTenant.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cacheByTenant.keys().next().value;
    if (oldestKey) cacheByTenant.delete(oldestKey);
  }
  cacheByTenant.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

function invalidateWorkingCalendar(tenantId = null) {
  if (tenantId) cacheByTenant.delete(String(tenantId));
  else cacheByTenant.clear();
}

module.exports = { getWorkingCalendar, invalidateWorkingCalendar };
