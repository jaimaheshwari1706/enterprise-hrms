const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { Tenant } = require('../src/models');
const { setTestTenantId } = require('../src/utils/tenantScope');

let mongoServer;

async function connectTestDB({ createDefaultTenant = true } = {}) {
  // Explicit launchTimeout gives the in-memory mongod more headroom than the
  // library default (10s) when several suites are starting instances close
  // together — the default was intermittently too tight on this machine.
  mongoServer = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
  await mongoose.connect(mongoServer.getUri());
  setTestTenantId(null);
  if (createDefaultTenant) {
    const tenant = await Tenant.create({
      name: 'Test Organization',
      slug: 'test-organization',
      type: 'CORPORATE',
      status: 'ACTIVE',
      products: ['HRMS'],
      isDefault: true,
    });
    setTestTenantId(tenant._id);
  }
}

async function disconnectTestDB() {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  if (mongoServer) await mongoServer.stop();
}

async function clearTestDB({ createDefaultTenant = true } = {}) {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
  setTestTenantId(null);
  if (createDefaultTenant) {
    const tenant = await Tenant.create({
      name: 'Test Organization',
      slug: 'test-organization',
      type: 'CORPORATE',
      status: 'ACTIVE',
      products: ['HRMS'],
      isDefault: true,
    });
    setTestTenantId(tenant._id);
  }
}

module.exports = { connectTestDB, disconnectTestDB, clearTestDB };
