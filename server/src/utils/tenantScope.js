const { AsyncLocalStorage } = require('node:async_hooks');

const storage = new AsyncLocalStorage();
let testFallbackTenantId = null;

function normalizeTenantId(value) {
  if (!value) return null;
  return String(value._id || value);
}

function getTenantId() {
  const store = storage.getStore();
  if (store?.tenantId) return store.tenantId;
  if (process.env.NODE_ENV === 'test' && testFallbackTenantId) return testFallbackTenantId;
  return null;
}

function runWithTenant(tenantId, callback) {
  const normalized = normalizeTenantId(tenantId);
  if (!normalized) throw new Error('A valid tenantId is required to establish tenant scope');
  return storage.run({ tenantId: normalized }, callback);
}

function setTestTenantId(tenantId) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setTestTenantId is only available in NODE_ENV=test');
  }
  testFallbackTenantId = normalizeTenantId(tenantId);
}

module.exports = { getTenantId, runWithTenant, setTestTenantId };
