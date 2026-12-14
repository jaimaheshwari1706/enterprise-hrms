const STARTUP_CREDENTIALS = Object.freeze({ ADMIN_RESET_PASSWORD: process.env.ADMIN_RESET_PASSWORD });
require('dotenv').config();

const mongoose = require('mongoose');
const { User } = require('./src/models');
const { hashPassword } = require('./src/utils/password');
const seedSafety = require('./src/seed/seedSafety');

const RESET_PASSWORD_ENV = 'ADMIN_RESET_PASSWORD';

async function confirmAccountReset(email, {
    input = process.stdin,
    output = process.stdout,
    createInterface,
} = {}) {
    if (!input.isTTY || !output.isTTY) {
        throw new Error('Administrator password reset requires interactive account confirmation.');
    }
    const readline = require('node:readline/promises');
    const prompt = (createInterface || readline.createInterface)({ input, output });
    try {
        const answer = await prompt.question(`Type CONFIRM RESET ${email} to continue: `);
        if (answer !== `CONFIRM RESET ${email}`) throw new Error('Account reset confirmation did not match.');
    } finally {
        prompt.close();
    }
}

async function resetAdminPassword({
    environment = process.env,
    credentialSource = STARTUP_CREDENTIALS,
    database = mongoose,
    userModel = User,
    hash = hashPassword,
    promptCredential = seedSafety.readHiddenCredential,
    confirmReset = confirmAccountReset,
} = {}) {
    const target = await seedSafety.authorizeTarget({
        operation: 'admin-reset',
        environment,
    });
    if (!environment.ADMIN_RESET_EMAIL) throw new Error('ADMIN_RESET_EMAIL must explicitly identify the development account.');
    const newPassword = await seedSafety.acquireCredential(RESET_PASSWORD_ENV, {
        source: credentialSource,
        prompt: promptCredential,
    });
    await confirmReset(environment.ADMIN_RESET_EMAIL);

    const connection = await seedSafety.openAuthorizedDatabase(target, database);
    try {
        const user = await userModel.findOne({ email: environment.ADMIN_RESET_EMAIL })
            .select('+passwordHash +failedLoginAttempts +lockUntil');

        if (!user) throw new Error('Administrator account was not found.');
        if (user.role !== 'SUPER_ADMIN') throw new Error('Target account is not SUPER_ADMIN. Password was not changed.');

        user.passwordHash = await hash(newPassword);
        user.failedLoginAttempts = 0;
        user.lockUntil = null;
        await user.save();

        console.log('Development SUPER_ADMIN password reset completed.');
    } finally {
        await connection.close();
    }
}

function refuseStandaloneReset() {
    console.error('Standalone password reset is disabled until the approved development database trust mechanism exists. No account was accessed.');
    process.exitCode = 1;
}

if (require.main === module) {
    refuseStandaloneReset();
}

module.exports = {
    resetAdminPassword,
    confirmAccountReset,
    refuseStandaloneReset,
    readRequiredCredential: seedSafety.readRequiredCredential,
    assertNotProduction: seedSafety.requireExplicitEnvironment,
    RESET_PASSWORD_ENV,
};
