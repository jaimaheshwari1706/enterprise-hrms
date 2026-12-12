const getRedisClient = require('../config/redis');

function tenantCacheKey(tenantId, resource) {
  if (!tenantId) throw new Error('tenantId is required to build a tenant cache key');
  return `tenant:${String(tenantId)}:${resource}`;
}

async function invalidateDashboardCache(tenantId) {
  if (!tenantId) return;
  await getRedisClient().del(tenantCacheKey(tenantId, 'dashboard:hr'));
}

module.exports = { tenantCacheKey, invalidateDashboardCache };
