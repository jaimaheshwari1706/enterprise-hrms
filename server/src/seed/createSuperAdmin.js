const STARTUP_CREDENTIALS = Object.freeze({ SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD });
require('dotenv').config();

const mongoose = require('mongoose');
const { User } = require('../models');
const { ensureDefaultTenantForSetup, ensureMembership } = require('../services/membershipService');
const { hashPassword } = require('../utils/password');
const seedSafety = require('./seedSafety');

const ADMIN_EMAIL = 'admin@hrms.local';
const ADMIN_PASSWORD_ENV = 'SEED_ADMIN_PASSWORD';

async function run({
  environment = process.env,
  credentialSource = STARTUP_CREDENTIALS,
  database = mongoose,
  userModel = User,
  hash = hashPassword,
  promptCredential = seedSafety.readHiddenCredential,
  confirmTarget,
} = {}) {
  const target = await seedSafety.authorizeTarget({
    operation: 'admin-bootstrap',
    environment,
    confirmTarget,
  });
  const adminPassword = await seedSafety.acquireCredential(ADMIN_PASSWORD_ENV, {
    source: credentialSource,
    prompt: promptCredential,
  });
  const connection = await seedSafety.openAuthorizedDatabase(target, database);

  try {
    const tenant = await ensureDefaultTenantForSetup('Default Organization');
    const existing = await userModel.findOne({ email: ADMIN_EMAIL });
    let admin = existing;

    if (existing) {
      console.log('[seed:admin] SUPER_ADMIN already exists; its password was not changed.');
    } else {
      admin = await userModel.create({
        email: ADMIN_EMAIL,
        passwordHash: await hash(adminPassword),
        role: 'SUPER_ADMIN',
        isActive: true,
      });
      console.log('[seed:admin] Created SUPER_ADMIN account.');
    }

    await ensureMembership({ user: admin._id, tenant: tenant._id, role: 'SUPER_ADMIN', employee: admin.employee || null, source: 'ADMIN' });
  } finally {
    await connection.close();
  }
}

if (require.main === module) {
  run().catch(() => {
    console.error('[seed:admin] Failed. No credential values were logged.');
    process.exitCode = 1;
  });
}

module.exports = {
  run,
  readRequiredCredential: seedSafety.readRequiredCredential,
  assertNotProduction: seedSafety.requireExplicitEnvironment,
  ADMIN_PASSWORD_ENV,
};
