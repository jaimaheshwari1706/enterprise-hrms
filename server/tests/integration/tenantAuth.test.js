const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const { User, Tenant, TenantMembership, RefreshToken, TenantSelection, Department, Designation, Employee } = require('../../src/models');
const { hashPassword } = require('../../src/utils/password');
const { verifyAccessToken, hashToken } = require('../../src/utils/tokens');
const { setMembershipStatus } = require('../../src/services/membershipService');
const { createTestUser } = require('../helpers');

beforeAll(async () => connectTestDB());
afterAll(async () => disconnectTestDB());
afterEach(async () => clearTestDB());

const PASSWORD = 'Admin@123';
const cookieOf = (res) => {
  const value = (res.headers['set-cookie'] || []).find((item) => item.startsWith('refreshToken='));
  return value ? value.split(';')[0] : null;
};

async function createUser(email = 'member@test.com', role = 'HR_ADMIN') {
  const user = await createTestUser({
    email,
    passwordHash: await hashPassword(PASSWORD),
    role,
    isActive: true,
  });
  return user;
}

async function createSecondTenant(name = 'Second Organization') {
  // SINGLE_TENANT_MODE is intentionally enabled in the application. Tests
  // insert a second tenant directly to exercise selection/switching without
  // exposing a production tenant-creation path.
  const tenantId = new mongoose.Types.ObjectId();
  await Tenant.collection.insertOne({
    _id: tenantId,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    type: 'CORPORATE',
    status: 'ACTIVE',
    products: ['HRMS'],
    isDefault: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return Tenant.findById(tenantId);
}

async function addMembership(user, tenant, role = 'EMPLOYEE') {
  return TenantMembership.create({ user: user._id, tenant: tenant._id, role, status: 'ACTIVE', source: 'ADMIN' });
}

async function login(email = 'member@test.com') {
  return request(app).post('/api/auth/login').send({ email, password: PASSWORD });
}

describe('Tenant-aware authentication', () => {
  it('issues a tenant-bound access token and refresh row for a single membership', async () => {
    const user = await createUser();
    const res = await login();
    const tenant = await Tenant.findOne({ isDefault: true });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
    const claims = verifyAccessToken(res.body.data.accessToken);
    expect(String(claims.tid)).toBe(String(tenant._id));
    expect(claims.mv).toBe(0);
    expect(claims.sid).toBeTruthy();
    expect(res.body.data.user.tenant.id).toBe(String(tenant._id));
    expect(cookieOf(res)).toBeTruthy();
    const row = await RefreshToken.findOne({ user: user._id }).lean();
    expect(String(row.tenant)).toBe(String(tenant._id));
    expect(row.family).toBe(claims.sid);
    expect(row.membershipVersion).toBe(0);
  });

  it('requires organization selection without issuing a session when memberships are multiple', async () => {
    const user = await createUser();
    const secondTenant = await createSecondTenant();
    await addMembership(user, secondTenant, 'MANAGER');

    const res = await login();
    expect(res.status).toBe(200);
    expect(res.body.data.requiresTenantSelection).toBe(true);
    expect(res.body.data.selectionToken).toBeTruthy();
    expect(res.body.data.tenants).toHaveLength(2);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await RefreshToken.countDocuments({ user: user._id })).toBe(0);
    expect(await TenantSelection.countDocuments({ user: user._id, usedAt: null })).toBe(1);
  });

  it('consumes the tenant-selection token once and rejects replay without killing the winning session', async () => {
    const user = await createUser();
    const secondTenant = await createSecondTenant();
    await addMembership(user, secondTenant, 'MANAGER');
    const loginRes = await login();
    const selectionToken = loginRes.body.data.selectionToken;
    const tenantId = String(secondTenant._id);

    const first = await request(app).post('/api/auth/select-tenant').send({ selectionToken, tenantId });
    expect(first.status).toBe(200);
    const replay = await request(app).post('/api/auth/select-tenant').send({ selectionToken, tenantId });
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('TENANT_SELECTION_REPLAY');

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${first.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(String(me.body.data.tenant.id)).toBe(tenantId);
    expect(await TenantSelection.countDocuments({ user: user._id, usedAt: { $ne: null } })).toBe(1);
  });

  it('atomically allows only one concurrent tenant-selection token consumer', async () => {
    const user = await createUser();
    const secondTenant = await createSecondTenant();
    await addMembership(user, secondTenant, 'MANAGER');
    const loginRes = await login();
    const payload = {
      selectionToken: loginRes.body.data.selectionToken,
      tenantId: String(secondTenant._id),
    };

    const responses = await Promise.all([
      request(app).post('/api/auth/select-tenant').send(payload),
      request(app).post('/api/auth/select-tenant').send(payload),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 401]);
    const winner = responses.find((response) => response.status === 200);
    const loser = responses.find((response) => response.status === 401);
    expect(loser.body.code).toBe('TENANT_SELECTION_REPLAY');
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${winner.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(String(me.body.data.tenant.id)).toBe(String(secondTenant._id));
    expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: null })).toBe(1);
  });

  it('uses TenantMembership role rather than the legacy User.role for authorization', async () => {
    const user = await createUser('membership-admin@test.com', 'EMPLOYEE');
    const tenant = await Tenant.findOne({ isDefault: true });
    await TenantMembership.updateOne({ user: user._id, tenant: tenant._id }, { $set: { role: 'HR_ADMIN' } });

    const session = await login('membership-admin@test.com');
    expect(session.status).toBe(200);
    expect(session.body.data.user.role).toBe('HR_ADMIN');
    expect(verifyAccessToken(session.body.data.accessToken).role).toBe('HR_ADMIN');

    const created = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${session.body.data.accessToken}`)
      .send({ name: 'Accounts', code: 'ACC' });
    expect(created.status).toBe(201);
  });

  it('does not grant HR permissions when only the legacy User.role is elevated', async () => {
    const user = await createUser('legacy-admin@test.com', 'EMPLOYEE');
    await User.updateOne({ _id: user._id }, { $set: { role: 'SUPER_ADMIN' } });

    const session = await login('legacy-admin@test.com');
    expect(session.status).toBe(200);
    expect(session.body.data.user.role).toBe('EMPLOYEE');

    const denied = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${session.body.data.accessToken}`)
      .send({ name: 'Restricted', code: 'RST' });
    expect(denied.status).toBe(403);
  });

  it('hydrates the tenant employee profile on the authenticated current-user endpoint', async () => {
    const user = await createUser('linked-employee@test.com', 'HR_ADMIN');
    const tenant = await Tenant.findOne({ isDefault: true });
    const department = await Department.create({ name: 'Engineering', code: 'ENG' });
    const designation = await Designation.create({ name: 'Engineer', code: 'ENG1', department: department._id });
    const employee = await Employee.create({
      employeeId: 'EMP-ME-001',
      firstName: 'Linked',
      lastName: 'Employee',
      email: 'linked-employee@test.com',
      joiningDate: new Date('2024-01-01T00:00:00.000Z'),
      department: department._id,
      designation: designation._id,
      user: user._id,
    });
    await TenantMembership.updateOne(
      { user: user._id, tenant: tenant._id },
      { $set: { employee: employee._id } }
    );

    const session = await login('linked-employee@test.com');
    const current = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${session.body.data.accessToken}`);

    expect(current.status).toBe(200);
    expect(current.body.data.user.employee.firstName).toBe('Linked');
    expect(String(current.body.data.user.employee._id)).toBe(String(employee._id));
  });

  it('disables public registration by default', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ fullName: 'New Employee', email: 'new-employee@test.com', password: 'StrongPass@123' });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('REGISTRATION_DISABLED');
    expect(await User.exists({ email: 'new-employee@test.com' })).toBeFalsy();
  });

  it('switches tenants only when access and refresh tokens share the same session family', async () => {
    const user = await createUser();
    const secondTenant = await createSecondTenant();
    await addMembership(user, secondTenant, 'MANAGER');

    const loginRes = await login();
    const selectionRes = await request(app).post('/api/auth/select-tenant').send({
      selectionToken: loginRes.body.data.selectionToken,
      tenantId: String((await Tenant.findOne({ isDefault: true }))._id),
    });
    expect(selectionRes.status).toBe(200);

    const otherSession = await login();
    // First, use a cookie from a different login family; it must not be
    // consumed or revoked just because its browser tab had a stale access token.
    const mismatchWithOtherCookie = await request(app)
      .post('/api/auth/switch-tenant')
      .set('Authorization', `Bearer ${selectionRes.body.data.accessToken}`)
      .set('Cookie', cookieOf(otherSession))
      .send({ tenantId: String(secondTenant._id) });
    expect(mismatchWithOtherCookie.status).toBe(409);
    expect(mismatchWithOtherCookie.body.code).toBe('SESSION_MISMATCH');

    // The correct cookie is still live and can perform the switch.
    const switched = await request(app)
      .post('/api/auth/switch-tenant')
      .set('Authorization', `Bearer ${selectionRes.body.data.accessToken}`)
      .set('Cookie', cookieOf(selectionRes))
      .send({ tenantId: String(secondTenant._id) });
    expect(switched.status).toBe(200);
    expect(String(verifyAccessToken(switched.body.data.accessToken).tid)).toBe(String(secondTenant._id));
    const switchedClaims = verifyAccessToken(switched.body.data.accessToken);
    const switchedRefresh = await RefreshToken.findOne({ user: user._id, family: switchedClaims.sid, revokedAt: null }).lean();
    expect(String(switchedRefresh.tenant)).toBe(String(secondTenant._id));
    expect(switchedRefresh.family).toBe(switchedClaims.sid);

    // The unused `otherSession` remains unaffected.
    expect(await RefreshToken.exists({ tokenHash: hashToken(decodeURIComponent(cookieOf(otherSession).slice('refreshToken='.length))), revokedAt: null })).toBeTruthy();
  });

  it('allows a member to switch away from a suspended current tenant', async () => {
    const user = await createUser('suspended-source@test.com', 'HR_ADMIN');
    const sourceTenant = await Tenant.findOne({ isDefault: true });
    const targetTenant = await createSecondTenant('Available Organization');
    await addMembership(user, targetTenant, 'MANAGER');
    const session = await login('suspended-source@test.com');

    sourceTenant.status = 'SUSPENDED';
    await sourceTenant.save();

    const switched = await request(app)
      .post('/api/auth/switch-tenant')
      .set('Authorization', `Bearer ${session.body.data.accessToken}`)
      .set('Cookie', cookieOf(session))
      .send({ tenantId: String(targetTenant._id) });

    expect(switched.status).toBe(200);
    expect(String(verifyAccessToken(switched.body.data.accessToken).tid)).toBe(String(targetTenant._id));
  });

  it('does not log a user out of their current tenant when the target membership is missing', async () => {
    await createUser();
    const current = await login();
    const nonMemberTenant = await createSecondTenant();
    const response = await request(app)
      .post('/api/auth/switch-tenant')
      .set('Authorization', `Bearer ${current.body.data.accessToken}`)
      .set('Cookie', cookieOf(current))
      .send({ tenantId: String(nonMemberTenant._id) });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('TENANT_MEMBERSHIP_REQUIRED');
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${current.body.data.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('membership suspension and reactivation invalidates old access tokens', async () => {
    const user = await createUser();
    const tenant = await Tenant.findOne({ isDefault: true });
    const session = await login();
    const membership = await TenantMembership.findOne({ user: user._id, tenant: tenant._id });
    await createUser('backup-admin@test.com', 'HR_ADMIN');

    await setMembershipStatus({ userId: user._id, tenantId: tenant._id, status: 'SUSPENDED' });
    await setMembershipStatus({ userId: user._id, tenantId: tenant._id, status: 'ACTIVE' });

    const oldAccess = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${session.body.data.accessToken}`);
    expect(oldAccess.status).toBe(401);
    expect(oldAccess.body.code).toBe('TENANT_ACCESS_REVOKED');
    const refreshedLogin = await login();
    expect(refreshedLogin.status).toBe(200);
    const newClaims = verifyAccessToken(refreshedLogin.body.data.accessToken);
    expect(newClaims.mv).toBe(Number(membership.sessionVersion || 0) + 2);
  });

  it('tenant-scoped logout increments only the current membership version', async () => {
    const user = await createUser();
    const tenant = await Tenant.findOne({ isDefault: true });
    const session = await login();
    const secondTenant = await createSecondTenant();
    await addMembership(user, secondTenant, 'EMPLOYEE');

    const response = await request(app)
      .post('/api/auth/logout-all?scope=tenant')
      .set('Authorization', `Bearer ${session.body.data.accessToken}`)
      .set('Cookie', cookieOf(session));
    expect(response.status).toBe(200);
    expect(await TenantMembership.findOne({ user: user._id, tenant: tenant._id }).then((m) => m.sessionVersion)).toBe(1);
    expect(await TenantMembership.findOne({ user: user._id, tenant: secondTenant._id }).then((m) => m.sessionVersion)).toBe(0);
  });
});
