const fs = require('node:fs');
const path = require('node:path');
const EventEmitter = require('node:events');
const mongoose = require('mongoose');

const models = require('../../src/models');
const safety = require('../../src/seed/seedSafety');
const resetAdmin = require('../../reset-admin-password.cjs');
const createSuperAdmin = require('../../src/seed/createSuperAdmin');
const demoSeed = require('../../src/seed/seed');

const blockedPersistentEnvironment = (overrides = {}) => ({
  NODE_ENV: 'development',
  SEED_DATABASE_MODE: 'persistent-development',
  SEED_DATABASE_URI: 'mongodb://dev-principal:never-log@prod-alias.example.invalid:27017/enterprise_hrms_dev?tls=true',
  SEED_DATABASE_HOST: 'prod-alias.example.invalid',
  SEED_DATABASE_USER: 'dev-principal',
  ...overrides,
});

const rejectPrompt = jest.fn(async () => {
  throw new Error('No test prompt configured.');
});

describe('database target authorization', () => {
  it('requires an explicitly supplied NODE_ENV', async () => {
    await expect(safety.authorizeTarget({ operation: 'bulk-seed', environment: {} }))
      .rejects.toThrow(/NODE_ENV must be explicitly set/);
  });

  it('denies production even when legacy bypass flags are supplied', async () => {
    await expect(safety.authorizeTarget({
      operation: 'bulk-seed',
      environment: {
        NODE_ENV: 'production',
        SEED_ALLOW_ADMIN: 'true',
        SEED_ALLOW_DESTRUCTIVE: 'true',
      },
    })).rejects.toThrow(/disabled in production/);
  });

  it.each([
    ['URI plus matching host and principal', blockedPersistentEnvironment()],
    ['localhost and TLS', blockedPersistentEnvironment({
      SEED_DATABASE_URI: 'mongodb://dev-principal@localhost:27017/enterprise_hrms_dev?tls=true',
      SEED_DATABASE_HOST: 'localhost',
    })],
  ])('denies persistent configuration regardless of %s', async (_description, environment) => {
    const confirmTarget = jest.fn(async () => {});
    await expect(safety.authorizeTarget({ operation: 'admin-bootstrap', environment }))
      .rejects.toThrow(/Persistent database access is disabled/);
    await expect(safety.authorizeTarget({ operation: 'admin-bootstrap', environment, confirmTarget }))
      .rejects.toThrow(/Persistent database access is disabled/);
    expect(confirmTarget).not.toHaveBeenCalled();
  });

  it('permits test mode only with the script-owned disposable database', async () => {
    const target = await safety.authorizeTarget({
      operation: 'bulk-seed',
      environment: { NODE_ENV: 'test', MONGO_URI: 'mongodb://ignored.example.invalid/untrusted' },
    });
    expect(target.mode).toBe('disposable');
    await expect(safety.authorizeTarget({
      operation: 'bulk-seed',
      environment: { NODE_ENV: 'test', SEED_DATABASE_URI: 'mongodb://anything.invalid/db' },
    })).rejects.toThrow(/Persistent database access is disabled/);
  });

  it('defaults only bulk seed to disposable mode and requires explicit mode for admin scripts', async () => {
    expect((await safety.authorizeTarget({
      operation: 'bulk-seed', environment: { NODE_ENV: 'development' },
    })).mode).toBe('disposable');
    await expect(safety.authorizeTarget({
      operation: 'admin-bootstrap', environment: { NODE_ENV: 'development' },
    })).rejects.toThrow(/require explicit disposable database mode/);
    expect((await safety.authorizeTarget({
      operation: 'admin-bootstrap',
      environment: { NODE_ENV: 'development', SEED_DATABASE_MODE: 'disposable' },
    })).mode).toBe('disposable');
  });

  it('rejects unknown database modes and never uses MONGO_URI as a fallback', async () => {
    await expect(safety.authorizeTarget({
      operation: 'bulk-seed',
      environment: { NODE_ENV: 'development', SEED_DATABASE_MODE: 'unknown', MONGO_URI: 'mongodb://not-used/db' },
    })).rejects.toThrow(/Only the script-owned disposable/);

    const database = { connect: jest.fn(), disconnect: jest.fn() };
    const target = await safety.authorizeTarget({
      operation: 'bulk-seed',
      environment: { NODE_ENV: 'development', MONGO_URI: 'mongodb://not-used/db' },
    });
    const memoryServer = { getUri: () => 'mongodb://script-owned-memory/enterprise_hrms_disposable', stop: jest.fn() };
    const connection = await safety.openAuthorizedDatabase(target, database, {
      memoryServerFactory: jest.fn(async () => memoryServer),
    });
    expect(database.connect).toHaveBeenCalledWith('mongodb://script-owned-memory/enterprise_hrms_disposable');
    await connection.close();
  });
});

describe('credential and reset confirmation', () => {
  it('rejects missing and short credentials and accepts exactly 16 characters', () => {
    expect(() => safety.readRequiredCredential('CREDENTIAL', {})).toThrow(/Missing required runtime credential/);
    expect(() => safety.validateCredential('CREDENTIAL', 'x'.repeat(15))).toThrow(/at least 16 characters/);
    expect(safety.validateCredential('CREDENTIAL', 'x'.repeat(16))).toBe('x'.repeat(16));
  });

  it('fails reset confirmation closed without a TTY', async () => {
    await expect(resetAdmin.confirmAccountReset('admin@example.invalid', {
      input: { isTTY: false },
      output: { isTTY: false },
    })).rejects.toThrow(/requires interactive account confirmation/);
  });

  it('rejects mismatched reset confirmation and closes the prompt', async () => {
    const close = jest.fn();
    const createInterface = jest.fn(() => ({ question: jest.fn(async () => 'wrong confirmation'), close }));
    await expect(resetAdmin.confirmAccountReset('admin@example.invalid', {
      input: { isTTY: true },
      output: { isTTY: true },
      createInterface,
    })).rejects.toThrow(/confirmation did not match/);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('uses process.stdin when no terminal input is provided', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: false });
    try {
      expect(() => safety.readHiddenCredential('TEST_CREDENTIAL'))
        .toThrow(/hidden terminal input/);
    } finally {
      if (descriptor) Object.defineProperty(process.stdin, 'isTTY', descriptor);
      else delete process.stdin.isTTY;
    }
  });

  function createFakeTerminal() {
    class FakeTerminal extends EventEmitter {
      isTTY = true;
      setRawMode = jest.fn();
      resume() {}
      pause = jest.fn();
    }
    return new FakeTerminal();
  }

  it('reads hidden input without echoing the credential', async () => {
    const input = createFakeTerminal();
    const output = { isTTY: true, write: jest.fn() };
    const credential = 'test-only-hidden-value-1234';
    const pending = safety.readHiddenCredential('TEST_CREDENTIAL', { input, output });
    input.emit('data', Buffer.from(`${credential}\n`));
    await expect(pending).resolves.toBe(credential);
    expect(output.write.mock.calls.flat().join('')).not.toContain(credential);
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  });

  it('cancels hidden input on Ctrl+C without outputting buffered credentials', async () => {
    const input = createFakeTerminal();
    const output = { isTTY: true, write: jest.fn() };
    const pending = safety.readHiddenCredential('TEST_CREDENTIAL', { input, output });
    input.emit('data', Buffer.from(`private-buffer\u0003`));
    await expect(pending).rejects.toThrow(/cancelled/);
    expect(output.write.mock.calls.flat().join('')).not.toContain('private-buffer');
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  });

  it('rejects short hidden credentials and restores terminal state', async () => {
    const input = createFakeTerminal();
    const output = { isTTY: true, write: jest.fn() };
    const pending = safety.readHiddenCredential('TEST_CREDENTIAL', { input, output });
    input.emit('data', Buffer.from('too-short\n'));
    await expect(pending).rejects.toThrow(/at least 16 characters/);
    expect(output.write.mock.calls.flat().join('')).not.toContain('too-short');
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
  });

  it('restores terminal state after input errors and suppresses error details', async () => {
    const input = createFakeTerminal();
    const output = { isTTY: true, write: jest.fn() };
    const pending = safety.readHiddenCredential('TEST_CREDENTIAL', { input, output });
    input.emit('error', new Error('private-input-error-payload'));
    await expect(pending).rejects.toThrow(/^Credential input failed\.$/);
    expect(output.write.mock.calls.flat().join('')).not.toContain('private-input-error-payload');
    expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
    expect(input.listenerCount('error')).toBe(0);
    expect(input.listenerCount('data')).toBe(0);
  });

  it('makes the standalone reset CLI explicitly refuse operation', () => {
    const previousExitCode = process.exitCode;
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      resetAdmin.refuseStandaloneReset();
      expect(process.exitCode).toBe(1);
      const output = error.mock.calls.flat().join(' ');
      expect(output).toMatch(/disabled until the approved development database trust mechanism exists/);
      expect(output).not.toMatch(/mongodb:\/\/|password value|hash/i);
    } finally {
      process.exitCode = previousExitCode;
      error.mockRestore();
    }
  });
});

describe('denied operations never reach database writes', () => {
  const noConnectDatabase = () => ({
    connect: jest.fn(),
    disconnect: jest.fn(),
    dropDatabase: jest.fn(),
  });

  it.each([
    ['reset', (options) => resetAdmin.resetAdminPassword(options)],
    ['admin bootstrap', (options) => createSuperAdmin.run(options)],
    ['bulk seed', (options) => demoSeed.run(options)],
  ])('%s makes no connection or write when persistent authorization is rejected', async (_name, run) => {
    const database = noConnectDatabase();
    const userModel = { findOne: jest.fn(), create: jest.fn() };
    const originalLog = jest.spyOn(console, 'log').mockImplementation(() => {});
    const originalError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const modelSpies = [];
    const writeMethods = ['create', 'insertMany', 'deleteMany', 'deleteOne', 'updateOne', 'updateMany', 'findOneAndUpdate', 'bulkWrite'];
    for (const model of Object.values(models)) {
      for (const method of writeMethods) {
        if (model && typeof model[method] === 'function') modelSpies.push(jest.spyOn(model, method));
      }
    }
    const saveSpy = jest.spyOn(models.User.prototype, 'save');
    try {
      await expect(run({
        environment: blockedPersistentEnvironment(),
        credentialSource: { ADMIN_RESET_PASSWORD: 'test-only-credential-0001', SEED_ADMIN_PASSWORD: 'test-only-credential-0002', DEMO_SEED_PASSWORD: 'test-only-credential-0003' },
        promptCredential: rejectPrompt,
        database,
        userModel,
      })).rejects.toThrow(/Persistent database access is disabled/);
      expect(database.connect).not.toHaveBeenCalled();
      expect(database.dropDatabase).not.toHaveBeenCalled();
      expect(userModel.findOne).not.toHaveBeenCalled();
      expect(userModel.create).not.toHaveBeenCalled();
      for (const spy of modelSpies) expect(spy).not.toHaveBeenCalled();
      expect(saveSpy).not.toHaveBeenCalled();
      const output = [...originalLog.mock.calls, ...originalError.mock.calls].flat().join(' ');
      expect(output).not.toMatch(/test-only-credential|passwordHash|mongodb:\/\//i);
      if (originalLog.mockRestore) originalLog.mockRestore();
      if (originalError.mockRestore) originalError.mockRestore();
    } finally {
      for (const spy of modelSpies) spy.mockRestore();
      saveSpy.mockRestore();
      originalLog.mockRestore();
      originalError.mockRestore();
    }
  });

  it.each([
    ['reset', (options) => resetAdmin.resetAdminPassword(options)],
    ['admin bootstrap', (options) => createSuperAdmin.run(options)],
    ['bulk seed', (options) => demoSeed.run(options)],
  ])('%s makes no connection in production even with legacy bypass flags', async (_name, run) => {
    const database = noConnectDatabase();
    const userModel = { findOne: jest.fn(), create: jest.fn() };
    await expect(run({
      environment: {
        NODE_ENV: 'production',
        SEED_ALLOW_ADMIN: 'true',
        SEED_ALLOW_DESTRUCTIVE: 'true',
      },
      credentialSource: {},
      promptCredential: rejectPrompt,
      database,
      userModel,
    })).rejects.toThrow(/disabled in production/);
    expect(database.connect).not.toHaveBeenCalled();
    expect(database.dropDatabase).not.toHaveBeenCalled();
    expect(userModel.findOne).not.toHaveBeenCalled();
    expect(userModel.create).not.toHaveBeenCalled();
  });

  it('does not connect or perform seed deletions when the environment is missing', async () => {
    const database = noConnectDatabase();
    const deletions = Object.values(models)
      .filter((model) => model && typeof model.deleteMany === 'function')
      .map((model) => jest.spyOn(model, 'deleteMany'));
    try {
      await expect(demoSeed.run({
        environment: {}, credentialSource: {}, promptCredential: rejectPrompt, database,
      })).rejects.toThrow(/NODE_ENV must be explicitly set/);
      expect(database.connect).not.toHaveBeenCalled();
      expect(database.dropDatabase).not.toHaveBeenCalled();
      for (const deletion of deletions) expect(deletion).not.toHaveBeenCalled();
    } finally {
      for (const deletion of deletions) deletion.mockRestore();
    }
  });

  it('resets a mocked development account on disposable MongoMemoryServer without logging secrets', async () => {
    const secret = 'test-only-reset-credential-1234';
    const hash = 'test-only-hash-value-5678';
    const user = { role: 'SUPER_ADMIN', isActive: false, save: jest.fn() };
    const query = { select: jest.fn(async () => user) };
    const userModel = { findOne: jest.fn(() => query) };
    const output = jest.spyOn(console, 'log').mockImplementation(() => {});
    const database = new mongoose.Mongoose();
    try {
      await resetAdmin.resetAdminPassword({
        environment: { NODE_ENV: 'test', ADMIN_RESET_EMAIL: 'admin@example.invalid' },
        credentialSource: { ADMIN_RESET_PASSWORD: secret },
        database,
        userModel,
        hash: jest.fn(async () => hash),
        confirmReset: jest.fn(async () => {}),
      });
      expect(user.save).toHaveBeenCalledTimes(1);
      expect(user.passwordHash).toBe(hash);
      expect(user.isActive).toBe(false);
      const printed = output.mock.calls.flat().join(' ');
      expect(printed).not.toContain(secret);
      expect(printed).not.toContain(hash);
      expect(printed).not.toMatch(/mongodb:\/\//i);
    } finally {
      output.mockRestore();
      if (database.connection.readyState !== 0) await database.disconnect();
    }
  });
});

describe('database resource cleanup', () => {
  it('disconnects and stops the owned server after a rejected connection, preserving the original error', async () => {
    const originalError = new Error('connection rejected');
    const database = {
      connect: jest.fn(async () => { throw originalError; }),
      disconnect: jest.fn(async () => { throw new Error('disconnect cleanup failed'); }),
    };
    const memoryServer = {
      getUri: () => 'mongodb://script-owned-memory/enterprise_hrms_disposable',
      stop: jest.fn(async () => { throw new Error('memory cleanup failed'); }),
    };
    await expect(safety.openAuthorizedDatabase({ mode: 'disposable' }, database, {
      memoryServerFactory: jest.fn(async () => memoryServer),
    })).rejects.toBe(originalError);
    expect(database.disconnect).toHaveBeenCalledTimes(1);
    expect(memoryServer.stop).toHaveBeenCalledTimes(1);
  });

  it('closes Mongoose and stops MongoMemoryServer after a successful disposable connection', async () => {
    const target = await safety.authorizeTarget({
      operation: 'bulk-seed', environment: { NODE_ENV: 'test' },
    });
    const database = new mongoose.Mongoose();
    const connection = await safety.openAuthorizedDatabase(target, database);
    expect(database.connection.readyState).toBe(1);
    await connection.close();
    expect(database.connection.readyState).toBe(0);
  });
});

describe('source credential hygiene', () => {
  it('contains no fixed password constants, password-bearing logs, or argv credential handling', () => {
    const files = [
      path.resolve(__dirname, '../../reset-admin-password.cjs'),
      path.resolve(__dirname, '../../src/seed/createSuperAdmin.js'),
      path.resolve(__dirname, '../../src/seed/seed.js'),
    ];
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      expect(/\b(?:const|let)\s+\w*(?:PASSWORD|PASSWD)\s*=\s*['"`]/i.test(source)).toBe(false);
      expect(/console\.(?:log|info|warn|error)\s*\([^\n]*(?:\$\{[^}]*password|,\s*(?:newPassword|adminPassword|demoPassword|passwordHash)\b)/i.test(source)).toBe(false);
      expect(/process\.argv[^\n]*(?:password|credential)/i.test(source)).toBe(false);
    }
  });
});
