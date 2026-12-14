'use strict';

const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { comparePassword } = require('../../src/utils/password');
const models = require('../../src/models');
const { run } = require('../../src/seed/seed');

const SNAPSHOT_MODELS = [
  'User', 'TenantMembership', 'Employee', 'Department', 'Salary', 'Attendance',
  'LeaveRequest', 'Approval', 'Payroll', 'Notification',
];

async function snapshotDatabase() {
  const snapshot = {};
  for (const name of SNAPSHOT_MODELS) {
    const query = models[name].find({});
    if (name === 'User') query.select('+passwordHash');
    snapshot[name] = await query.lean();
  }
  return snapshot;
}

function createDatabaseProbe({ failDisconnect = false } = {}) {
  const probe = { connected: false, disconnected: false, snapshot: null };
  return {
    probe,
    database: {
      connect: async (uri) => {
        await mongoose.connect(uri);
        probe.connected = true;
      },
      disconnect: async () => {
        probe.snapshot = await snapshotDatabase();
        probe.disconnected = true;
        await mongoose.disconnect();
        if (failDisconnect) throw new Error('test cleanup failure');
      },
    },
  };
}

async function createTrackedMemoryServer(tracker) {
  const server = await MongoMemoryServer.create({ instance: { dbName: 'enterprise_hrms_disposable' } });
  tracker.started += 1;
  const stop = server.stop.bind(server);
  server.stop = async (...args) => {
    tracker.stopped += 1;
    return stop(...args);
  };
  return server;
}

describe('disposable demo seed role separation', () => {
  let logSpy;
  let infoSpy;
  let warnSpy;
  let errorSpy;

  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

  test('creates only manager and employee users with distinct private credentials and intact fixture links', async () => {
    const tracker = { started: 0, stopped: 0 };
    const { database, probe } = createDatabaseProbe();
    const credentials = [];
    const credentialGenerator = jest.fn(({ email }) => {
      const credential = `test-only-${credentials.length}-${email}-randomized`;
      credentials.push(credential);
      return credential;
    });
    const output = [];
    for (const spy of [logSpy, infoSpy, warnSpy, errorSpy]) {
      spy.mockImplementation((...args) => output.push(args.join(' ')));
    }

    await run({
      environment: { NODE_ENV: 'test' },
      database,
      credentialGenerator,
      memoryServerFactory: () => createTrackedMemoryServer(tracker),
    });

    const data = probe.snapshot;
    expect(probe.connected).toBe(true);
    expect(probe.disconnected).toBe(true);
    expect(tracker).toEqual({ started: 1, stopped: 1 });

    const roles = data.User.map((user) => user.role);
    expect(roles).toContain('MANAGER');
    expect(roles).toContain('EMPLOYEE');
    expect(roles).not.toContain('SUPER_ADMIN');
    expect(roles).not.toContain('HR_ADMIN');
    expect(roles.every((role) => ['MANAGER', 'EMPLOYEE'].includes(role))).toBe(true);
    expect(roles.filter((role) => role === 'MANAGER')).toHaveLength(5);
    expect(roles.filter((role) => role === 'EMPLOYEE')).toHaveLength(13);
    expect(data.TenantMembership).toHaveLength(data.User.length);
    expect(data.TenantMembership.every((membership) => ['MANAGER', 'EMPLOYEE'].includes(membership.role))).toBe(true);
    expect(data.Employee).toHaveLength(data.User.length);
    expect(data.User.every((user) => data.Employee.some((employee) => String(employee._id) === String(user.employee)))).toBe(true);
    for (const user of data.User) {
      const membership = data.TenantMembership.find((candidate) => String(candidate.user) === String(user._id));
      const employee = data.Employee.find((candidate) => String(candidate._id) === String(user.employee));
      expect(membership).toBeDefined();
      expect(membership.role).toBe(user.role);
      expect(String(employee.user)).toBe(String(user._id));
      expect(Object.hasOwn(user, 'credential')).toBe(false);
    }

    expect(new Set(credentials).size).toBe(credentials.length);
    expect(credentialGenerator).toHaveBeenCalledTimes(data.User.length);
    expect(new Set(data.User.map((user) => user.passwordHash)).size).toBe(data.User.length);
    for (const user of data.User) {
      const credential = credentials.find((candidate) => candidate.includes(user.email));
      expect(credential).toBeDefined();
      expect(await comparePassword(credential, user.passwordHash)).toBe(true);
    }
    expect(output.join('\n')).not.toContain('test-only-');

    const employeesById = new Map(data.Employee.map((employee) => [String(employee._id), employee]));
    const managerEmployees = new Set(data.Employee
      .filter((employee) => data.User.some((user) => user.role === 'MANAGER' && String(user.employee) === String(employee._id)))
      .map((employee) => String(employee._id)));
    const userIds = new Set(data.User.map((user) => String(user._id)));
    const departmentsByCode = new Map(data.Department.map((department) => [department.code, department]));
    expect(data.Department).toHaveLength(5);
    for (const department of data.Department) {
      expect(managerEmployees.has(String(department.head))).toBe(true);
      expect(employeesById.get(String(department.head)).department).toEqual(department._id);
    }
    for (const employee of data.Employee) {
      if (employee.manager) {
        expect(managerEmployees.has(String(employee.manager))).toBe(true);
        expect(employeesById.has(String(employee.manager))).toBe(true);
      }
    }
    for (const managerId of managerEmployees) {
      expect(data.Employee.some((employee) => String(employee._id) === managerId)).toBe(true);
    }
    expect([...departmentsByCode.keys()].sort()).toEqual(['ENG', 'FIN', 'HR', 'MKT', 'SALES']);

    expect(data.LeaveRequest).toHaveLength(8);
    const pendingLeaves = data.LeaveRequest.filter((leave) => leave.status === 'Pending');
    expect(pendingLeaves.length).toBeGreaterThan(0);
    for (const leave of data.LeaveRequest) {
      const employee = employeesById.get(String(leave.employee));
      expect(employee).toBeDefined();
      expect(managerEmployees.has(String(employee.manager))).toBe(true);
      if (leave.status === 'Pending') expect(leave.approver).toBeNull();
      else expect(String(leave.approver)).toBe(String(employee.manager));
    }
    for (const approval of data.Approval) {
      expect(employeesById.has(String(approval.requestedBy))).toBe(true);
      expect(managerEmployees.has(String(approval.approver))).toBe(true);
      expect(data.LeaveRequest.some((leave) => String(leave._id) === String(approval.requestId))).toBe(true);
    }
    for (const notification of data.Notification) expect(userIds.has(String(notification.user))).toBe(true);
    for (const record of [...data.Salary, ...data.Attendance, ...data.Payroll]) {
      expect(employeesById.has(String(record.employee))).toBe(true);
    }
    expect(data.Salary).toHaveLength(data.Employee.length);
    expect(data.Attendance.length).toBeGreaterThan(0);
    expect(data.Payroll.length).toBeGreaterThan(0);
  });

  test('closes the in-memory database after a seed failure without masking the seed error', async () => {
    const tracker = { started: 0, stopped: 0 };
    const { database, probe } = createDatabaseProbe({ failDisconnect: true });
    const output = [];
    let generated = 0;
    for (const spy of [logSpy, infoSpy, warnSpy, errorSpy]) {
      spy.mockImplementation((...args) => output.push(args.join(' ')));
    }

    await expect(run({
      environment: { NODE_ENV: 'test' },
      database,
      credentialGenerator: () => {
        generated += 1;
        if (generated === 2) throw new Error('injected seed failure');
        return `failure-test-credential-${generated}-long-enough`;
      },
      memoryServerFactory: () => createTrackedMemoryServer(tracker),
    })).rejects.toThrow('injected seed failure');

    expect(probe.connected).toBe(true);
    expect(probe.disconnected).toBe(true);
    expect(tracker).toEqual({ started: 1, stopped: 1 });
    expect(output.join('\n')).not.toContain('failure-test-credential-');
  });
});
