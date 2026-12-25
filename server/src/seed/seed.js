require('dotenv').config();
const mongoose = require('mongoose');
const env = require('../config/env');
const { hashPassword } = require('../utils/password');
const { User, Organization } = require('../models');

function requireEnv(names) {
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }
}

async function seedOrganization() {
  if (await Organization.exists({})) {
    console.log('[seed] Organization already exists, skipping');
    return;
  }

  requireEnv(['ORG_NAME', 'ORG_EMAIL']);

  // Unset optional values are undefined, so schema defaults apply.
  await Organization.create({
    name: process.env.ORG_NAME,
    email: process.env.ORG_EMAIL,
    phone: process.env.ORG_PHONE || undefined,
    address: process.env.ORG_ADDRESS || undefined,
    country: process.env.ORG_COUNTRY || undefined,
    timezone: process.env.ORG_TIMEZONE || undefined,
  });
  console.log('[seed] Created organization');
}

async function seedSuperAdmin() {
  if (await User.exists({ role: 'SUPER_ADMIN' })) {
    console.log('[seed] Super Admin already exists, skipping');
    return;
  }

  requireEnv(['SUPER_ADMIN_EMAIL', 'SUPER_ADMIN_PASSWORD']);

  await User.create({
    email: process.env.SUPER_ADMIN_EMAIL.trim().toLowerCase(),
    passwordHash: await hashPassword(process.env.SUPER_ADMIN_PASSWORD),
    role: 'SUPER_ADMIN',
  });
  console.log('[seed] Created Super Admin');
}

async function run() {
  await mongoose.connect(env.mongoUri);
  console.log(`[seed] Connected to MongoDB (${mongoose.connection.name})`);

  await seedOrganization();
  await seedSuperAdmin();

  await mongoose.disconnect();
  console.log('[seed] Done');
}

run().catch(async (err) => {
  console.error('[seed] failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});