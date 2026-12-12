// Creates a single SUPER_ADMIN login so Phase 3 (auth) can be tested before
// the full demo-data seed script exists (that comes in Phase 12).
//
// Usage: npm run seed:admin
require('dotenv').config();
const mongoose = require('mongoose');
const env = require('../config/env');
const { User } = require('../models');
const { ensureDefaultTenantForSetup, ensureMembership } = require('../services/membershipService');
const { hashPassword } = require('../utils/password');

const ADMIN_EMAIL = 'admin@hrms.local';
const ADMIN_PASSWORD = 'Admin@123';

async function run() {
  if (env.isProduction && process.env.SEED_ALLOW_ADMIN !== 'true') {
    throw new Error('Refusing to seed an administrator in production without SEED_ALLOW_ADMIN=true.');
  }
  await mongoose.connect(env.mongoUri);
  const tenant = await ensureDefaultTenantForSetup('Default Organization');

  const existing = await User.findOne({ email: ADMIN_EMAIL });
  let admin = existing;
  if (existing) {
    console.log(`[seed] SUPER_ADMIN already exists: ${ADMIN_EMAIL}`);
  } else {
    admin = await User.create({
      email: ADMIN_EMAIL,
      passwordHash: await hashPassword(ADMIN_PASSWORD),
      role: 'SUPER_ADMIN',
      isActive: true,
    });
    console.log('[seed] Created SUPER_ADMIN user:');
    console.log(`        email:    ${ADMIN_EMAIL}`);
    console.log(`        password: ${ADMIN_PASSWORD}`);
  }
  await ensureMembership({ user: admin._id, tenant: tenant._id, role: 'SUPER_ADMIN', employee: admin.employee || null, source: 'ADMIN' });

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
