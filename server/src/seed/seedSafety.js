'use strict';

const { MongoMemoryServer } = require('mongodb-memory-server');

const DISPOSABLE_MODE = 'disposable';

function fail(message) {
  throw new Error(message);
}

function requireExplicitEnvironment(environment = process.env) {
  const nodeEnv = environment.NODE_ENV;
  if (!nodeEnv) fail('NODE_ENV must be explicitly set before a seed or reset operation.');
  if (nodeEnv === 'production') fail('Seed and reset scripts are disabled in production.');
  if (nodeEnv !== 'development' && nodeEnv !== 'test') {
    fail('Seed and reset scripts require NODE_ENV=development or NODE_ENV=test.');
  }
  return nodeEnv;
}

function getTargetMode(operation, environment, nodeEnv) {
  const requestedMode = environment.SEED_DATABASE_MODE;
  if (environment.SEED_DATABASE_URI) {
    fail('Persistent database access is disabled until an independently provisioned development trust source is available.');
  }
  if (requestedMode === 'persistent-development') {
    fail('Persistent database access is disabled until an independently provisioned development trust source is available.');
  }
  if (requestedMode && requestedMode !== DISPOSABLE_MODE) {
    fail('Only the script-owned disposable database mode is supported.');
  }
  if (nodeEnv === 'development' && operation !== 'bulk-seed' && requestedMode !== DISPOSABLE_MODE) {
    fail('Administrator scripts require explicit disposable database mode. Persistent access is disabled.');
  }
  return { mode: DISPOSABLE_MODE, operation };
}

async function authorizeTarget({ operation, environment = process.env } = {}) {
  const nodeEnv = requireExplicitEnvironment(environment);
  return getTargetMode(operation, environment, nodeEnv);
}

function validateCredential(name, credential) {
  if (typeof credential !== 'string' || credential.trim().length === 0) {
    fail(`Missing required runtime credential: ${name}.`);
  }
  if (Array.from(credential).length < 16) {
    fail(`Runtime credential ${name} must be at least 16 characters.`);
  }
  return credential;
}

function readRequiredCredential(name, source = {}) {
  return validateCredential(name, source[name]);
}

function readHiddenCredential(name, { input = process.stdin, output = process.stderr } = {}) {
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    fail(`Credential ${name} must be supplied by an approved secret manager or hidden terminal input.`);
  }

  return new Promise((resolve, reject) => {
    let credential = '';
    let finished = false;
    let rawModeEnabled = false;
    const finish = (error) => {
      if (finished) return;
      finished = true;
      input.removeListener('data', onData);
      input.removeListener('error', onInputError);
      let cleanupError = null;
      if (rawModeEnabled) {
        try {
          input.setRawMode(false);
        } catch {
          cleanupError = new Error('Terminal input cleanup failed.');
        }
      }
      try {
        input.pause();
      } catch {
        cleanupError ||= new Error('Terminal input cleanup failed.');
      }
      try {
        output.write('\n');
      } catch {
        cleanupError ||= new Error('Terminal input cleanup failed.');
      }
      if (error) reject(error);
      else if (cleanupError) reject(cleanupError);
      else {
        try {
          resolve(validateCredential(name, credential));
        } catch (validationError) {
          reject(validationError);
        }
      }
    };
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') return finish(new Error('Credential input cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') {
          credential = Array.from(credential).slice(0, -1).join('');
        } else {
          credential += character;
        }
      }
    };
    const onInputError = () => finish(new Error('Credential input failed.'));

    try {
      output.write(`Enter ${name} (input hidden): `);
      input.on('error', onInputError);
      input.on('data', onData);
      input.setRawMode(true);
      rawModeEnabled = true;
      input.resume();
    } catch {
      finish(new Error('Credential input failed.'));
    }
  });
}

async function acquireCredential(name, { source = {}, prompt = readHiddenCredential } = {}) {
  if (typeof source[name] === 'string' && source[name].length > 0) {
    return validateCredential(name, source[name]);
  }
  return prompt(name);
}

async function openAuthorizedDatabase(target, database, { memoryServerFactory = MongoMemoryServer.create } = {}) {
  let memoryServer = null;
  let connected = false;
  let connectionAttempted = false;
  const cleanup = async () => {
    const actions = [];
    if (connectionAttempted && database && typeof database.disconnect === 'function') {
      actions.push(Promise.resolve().then(() => database.disconnect()));
    }
    if (memoryServer) actions.push(Promise.resolve().then(() => memoryServer.stop()));
    await Promise.allSettled(actions);
  };
  try {
    if (!target || target.mode !== DISPOSABLE_MODE) fail('Database target was not authorized for disposable access.');
    memoryServer = await memoryServerFactory({ instance: { dbName: 'enterprise_hrms_disposable' } });
    connectionAttempted = true;
    await database.connect(memoryServer.getUri('enterprise_hrms_disposable'));
    connected = true;
    return {
      mode: target.mode,
      databaseName: target.databaseName || 'enterprise_hrms_disposable',
      close: async () => {
        try {
          if (connected) await database.disconnect();
        } finally {
          if (memoryServer) await memoryServer.stop();
        }
      },
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

module.exports = {
  DISPOSABLE_MODE,
  authorizeTarget,
  acquireCredential,
  validateCredential,
  readRequiredCredential,
  readHiddenCredential,
  openAuthorizedDatabase,
};
