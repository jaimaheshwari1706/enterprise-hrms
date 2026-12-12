const mongoose = require('mongoose');
const { getTenantId } = require('./tenantScope');

function scopedFilter(filter, tenantId) {
  return { $and: [filter || {}, { tenantId }] };
}

function rejectTenantMutation(update) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) {
    throw new Error('Tenant-scoped bulk updates must use MongoDB update operators');
  }
  const buckets = Object.keys(update).some((key) => key.startsWith('$'))
    ? Object.values(update).filter((value) => value && typeof value === 'object' && !Array.isArray(value))
    : [update];
  for (const bucket of buckets) {
    if (Object.keys(bucket).some((path) => path === 'tenantId' || path.startsWith('tenantId.'))) {
      throw new Error('tenantId is immutable and cannot be changed by bulkWrite');
    }
  }
  if (update.$rename && Object.values(update.$rename).some((target) => target === 'tenantId' || String(target).startsWith('tenantId.'))) {
    throw new Error('tenantId cannot be targeted by $rename');
  }
}

function withTenantOnInsert(update, tenantId) {
  const next = { ...(update || {}) };
  next.$setOnInsert = { ...(next.$setOnInsert || {}), tenantId };
  return next;
}

async function tenantBulkWrite(Model, operations, options = {}) {
  const rawTenantId = getTenantId();
  if (!rawTenantId || !mongoose.Types.ObjectId.isValid(rawTenantId)) {
    throw new Error('Tenant context is required for bulkWrite');
  }
  const tenantId = new mongoose.Types.ObjectId(rawTenantId);
  const scopedOperations = operations.map((operation) => {
    if (operation.insertOne) {
      const document = { ...operation.insertOne.document };
      if (document.tenantId && String(document.tenantId) !== String(tenantId)) {
        throw new Error('Bulk insert document belongs to another tenant');
      }
      document.tenantId = tenantId;
      return { insertOne: { ...operation.insertOne, document } };
    }

    for (const name of ['updateOne', 'updateMany']) {
      if (operation[name]) {
        const item = { ...operation[name] };
        rejectTenantMutation(item.update);
        item.filter = scopedFilter(item.filter, tenantId);
        if (item.upsert) item.update = withTenantOnInsert(item.update, tenantId);
        return { [name]: item };
      }
    }

    for (const name of ['deleteOne', 'deleteMany']) {
      if (operation[name]) {
        const item = { ...operation[name], filter: scopedFilter(operation[name].filter, tenantId) };
        return { [name]: item };
      }
    }

    if (operation.replaceOne) {
      const item = { ...operation.replaceOne };
      const replacement = { ...(item.replacement || {}) };
      if (replacement.tenantId && String(replacement.tenantId) !== String(tenantId)) {
        throw new Error('Replacement document belongs to another tenant');
      }
      replacement.tenantId = tenantId;
      item.filter = scopedFilter(item.filter, tenantId);
      item.replacement = replacement;
      return { replaceOne: item };
    }

    throw new Error('Unsupported tenant-scoped bulkWrite operation');
  });

  return Model.bulkWrite(scopedOperations, options);
}

module.exports = tenantBulkWrite;
