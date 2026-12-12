require('dotenv').config();

const mongoose = require('mongoose');
const env = require('./src/config/env');
const { User } = require('./src/models');
const { hashPassword } = require('./src/utils/password');

const ADMIN_EMAIL = 'admin@hrms.local';
const NEW_PASSWORD = 'Admin@123';

async function resetAdminPassword() {
    await mongoose.connect(env.mongoUri);

    try {
        const user = await User.findOne({
            email: ADMIN_EMAIL
        }).select('+passwordHash +failedLoginAttempts +lockUntil');

        if (!user) {
            throw new Error(
                'Admin account not found. Run npm run seed:admin first.'
            );
        }

        if (user.role !== 'SUPER_ADMIN') {
            throw new Error(
                'Account exists but is not SUPER_ADMIN. Password not changed.'
            );
        }

        user.passwordHash = await hashPassword(NEW_PASSWORD);
        user.isActive = true;
        user.failedLoginAttempts = 0;
        user.lockUntil = null;

        await user.save();

        console.log('--------------------------------');
        console.log('SUPER ADMIN PASSWORD RESET');
        console.log('--------------------------------');
        console.log('Email:', user.email);
        console.log('Role:', user.role);
        console.log('Password:', NEW_PASSWORD);
        console.log('Status: SUCCESS');
    } finally {
        await mongoose.disconnect();
    }
}

resetAdminPassword().catch(error => {
    console.error('RESET FAILED:', error.message);
    process.exitCode = 1;
});
