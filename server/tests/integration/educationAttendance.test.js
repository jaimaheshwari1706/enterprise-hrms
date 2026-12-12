const request = require('supertest');
const mongoose = require('mongoose');
const crypto = require('node:crypto');
const app = require('../../src/app');
const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const { User, Tenant, TenantMembership, ProductEntitlement, EducationAttendanceRecord } = require('../../src/models');
const { hashPassword } = require('../../src/utils/password');

const PASSWORD = 'Attendance@123';
process.env.EDUCATION_QR_SECRET = process.env.EDUCATION_QR_SECRET || crypto.randomBytes(48).toString('hex');

beforeAll(async () => connectTestDB());
afterAll(async () => disconnectTestDB());
afterEach(async () => clearTestDB());

async function createTenant({ name, type }) {
  const id = new mongoose.Types.ObjectId();
  await Tenant.collection.insertOne({ _id: id, name, slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(id).slice(-6)}`, type, status: 'ACTIVE', products: ['EDUCATION'], isDefault: false, createdAt: new Date(), updatedAt: new Date() });
  await ProductEntitlement.create({ tenantId: id, productCode: 'EDUCATION', status: 'ACTIVE', planCode: 'EDU_PRO', payloadHash: 'b'.repeat(64), features: [{ code: 'ACADEMIC_MANAGEMENT', enabled: true }, { code: 'ATTENDANCE', enabled: true }], limits: { campuses: 5, students: 500, staff: 50 } });
  return Tenant.findById(id);
}
async function createLogin(tenant, email, role, links = {}) {
  const user = await User.create({ email, passwordHash: await hashPassword(PASSWORD), role: 'EMPLOYEE', isActive: true });
  await TenantMembership.create({ user: user._id, tenant: tenant._id, role, status: 'ACTIVE', source: 'ADMIN', ...links });
  const response = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  expect(response.status).toBe(200);
  return { user, token: response.body.data.accessToken, headers: { Authorization: `Bearer ${response.body.data.accessToken}` } };
}
async function createSchoolBase(headers) {
  const campus = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Main Campus', code: 'MAIN' });
  const year = await request(app).post('/api/education/academic-years').set(headers).send({ name: '2026-27', code: 'AY2026', startDate: '2026-04-01', endDate: '2027-03-31', status: 'CURRENT' });
  const cls = await request(app).post('/api/education/school/classes').set(headers).send({ name: 'Class 10', code: 'CLASS10' });
  const section = await request(app).post('/api/education/school/sections').set(headers).send({ campus: campus.body.data._id, academicYear: year.body.data._id, schoolClass: cls.body.data._id, name: 'A', capacity: 40 });
  const subject = await request(app).post('/api/education/school/subjects').set(headers).send({ name: 'Mathematics', code: 'MATH10', schoolClass: cls.body.data._id });
  const faculty = await request(app).post('/api/education/faculty').set(headers).send({ facultyCode: 'FAC-01', firstName: 'Riya', campus: campus.body.data._id, joiningDate: '2024-06-01' });
  expect([campus.status, year.status, cls.status, section.status, subject.status, faculty.status]).toEqual([201, 201, 201, 201, 201, 201]);
  return { campus: campus.body.data, year: year.body.data, cls: cls.body.data, section: section.body.data, subject: subject.body.data, faculty: faculty.body.data };
}

 describe('Education attendance engine', () => {
  it('creates a school faculty assignment, issues an ID-card QR and records attendance once', async () => {
    const tenant = await createTenant({ name: 'Oak School', type: 'SCHOOL' });
    const admin = await createLogin(tenant, 'admin@oak.test', 'INSTITUTION_ADMIN');
    const base = await createSchoolBase(admin.headers);
    const student = await request(app).post('/api/education/students').set(admin.headers).send({ admissionNo: 'OAK-001', firstName: 'Asha', admissionDate: '2026-06-01', campus: base.campus._id });
    const enrollment = await request(app).post('/api/education/enrollments').set(admin.headers).send({ student: student.body.data._id, academicYear: base.year._id, campus: base.campus._id, class: base.cls._id, section: base.section._id, rollNumber: '01' });
    expect(enrollment.status).toBe(201);

    const assignment = await request(app).post('/api/education/attendance/assignments').set(admin.headers).send({ faculty: base.faculty._id, academicYear: base.year._id, campus: base.campus._id, subject: base.subject._id, schoolClass: base.cls._id, section: base.section._id });
    expect(assignment.status).toBe(201);
    const issued = await request(app).post(`/api/education/students/${student.body.data._id}/qr-credential`).set(admin.headers).send({});
    expect(issued.status).toBe(201);
    expect(issued.body.data.qrPayload).toHaveLength(43);

    const session = await request(app).post('/api/education/attendance/sessions').set(admin.headers).send({
      academicYear: base.year._id, campus: base.campus._id, subject: base.subject._id, faculty: base.faculty._id,
      schoolClass: base.cls._id, section: base.section._id, sessionDate: '2026-11-25',
      startsAt: '2026-11-25T09:00:00.000Z', endsAt: '2026-11-25T10:00:00.000Z', method: 'ID_CARD_QR',
    });
    expect(session.status).toBe(201);
    const opened = await request(app).post(`/api/education/attendance/sessions/${session.body.data._id}/open`).set(admin.headers).send({});
    expect(opened.status).toBe(200);

    const scan = { sessionId: session.body.data._id, qrPayload: issued.body.data.qrPayload };
    const first = await request(app).post('/api/education/attendance/scan/id-card').set(admin.headers).send(scan);
    const second = await request(app).post('/api/education/attendance/scan/id-card').set(admin.headers).send(scan);
    expect(first.status).toBe(200);
    expect(first.body.data.duplicate).toBe(false);
    expect(second.status).toBe(200);
    expect(second.body.data.duplicate).toBe(true);
    expect(await EducationAttendanceRecord.countDocuments({ session: session.body.data._id })).toBe(1);

    const closed = await request(app).post(`/api/education/attendance/sessions/${session.body.data._id}/close`).set(admin.headers).send({});
    expect(closed.status).toBe(200);
    const published = await request(app).post(`/api/education/attendance/sessions/${session.body.data._id}/publish`).set(admin.headers).send({});
    expect(published.status).toBe(200);
  });

  it('rotates college dynamic QR and accepts attendance only from the linked enrolled student', async () => {
    const tenant = await createTenant({ name: 'River College', type: 'COLLEGE' });
    const admin = await createLogin(tenant, 'admin@river.test', 'INSTITUTION_ADMIN');
    const campus = await request(app).post('/api/education/campuses').set(admin.headers).send({ name: 'Central', code: 'CENTRAL' });
    const year = await request(app).post('/api/education/academic-years').set(admin.headers).send({ name: '2026-27', code: 'AY2026', startDate: '2026-06-01', endDate: '2027-05-31', status: 'CURRENT' });
    const department = await request(app).post('/api/education/college/departments').set(admin.headers).send({ campus: campus.body.data._id, name: 'Computer Science', code: 'CSE' });
    const program = await request(app).post('/api/education/college/programs').set(admin.headers).send({ campus: campus.body.data._id, department: department.body.data._id, name: 'BCA', code: 'BCA', durationSemesters: 6 });
    const subject = await request(app).post('/api/education/college/subjects').set(admin.headers).send({ name: 'Data Structures', code: 'DSA', program: program.body.data._id, semester: 3 });
    const faculty = await request(app).post('/api/education/faculty').set(admin.headers).send({ facultyCode: 'C-FAC-01', firstName: 'Arun', campus: campus.body.data._id, department: department.body.data._id, joiningDate: '2024-06-01' });
    const student = await request(app).post('/api/education/students').set(admin.headers).send({ admissionNo: 'RIV-001', firstName: 'Aarav', email: 'student@river.test', admissionDate: '2026-06-01', campus: campus.body.data._id });
    const enrollment = await request(app).post('/api/education/enrollments').set(admin.headers).send({ student: student.body.data._id, academicYear: year.body.data._id, campus: campus.body.data._id, department: department.body.data._id, program: program.body.data._id, semester: 3, rollNumber: 'BCA-03' });
    expect([campus.status, year.status, department.status, program.status, subject.status, faculty.status, student.status, enrollment.status]).toEqual([201, 201, 201, 201, 201, 201, 201, 201]);
    const assignment = await request(app).post('/api/education/attendance/assignments').set(admin.headers).send({ faculty: faculty.body.data._id, academicYear: year.body.data._id, campus: campus.body.data._id, subject: subject.body.data._id, program: program.body.data._id, semester: 3 });
    expect(assignment.status).toBe(201);
    const session = await request(app).post('/api/education/attendance/sessions').set(admin.headers).send({ academicYear: year.body.data._id, campus: campus.body.data._id, subject: subject.body.data._id, faculty: faculty.body.data._id, program: program.body.data._id, semester: 3, sessionDate: '2026-11-25', startsAt: '2026-11-25T09:00:00.000Z', endsAt: '2026-11-25T10:00:00.000Z', method: 'DYNAMIC_QR' });
    expect(session.status).toBe(201);
    await request(app).post(`/api/education/attendance/sessions/${session.body.data._id}/open`).set(admin.headers).send({});
    const qr1 = await request(app).post(`/api/education/attendance/sessions/${session.body.data._id}/dynamic-qr`).set(admin.headers).send({});
    const qr2 = await request(app).post(`/api/education/attendance/sessions/${session.body.data._id}/dynamic-qr`).set(admin.headers).send({});
    expect(qr1.status).toBe(200); expect(qr2.status).toBe(200);

    const studentIdentity = await User.create({ email: 'student@river.test', passwordHash: await hashPassword(PASSWORD), role: 'EMPLOYEE', isActive: true });
    const linked = await request(app).post(`/api/education/students/${student.body.data._id}/link-account`).set(admin.headers).send({ userId: studentIdentity._id });
    expect(linked.status).toBe(200);
    const studentLogin = await request(app).post('/api/auth/login').send({ email: 'student@river.test', password: PASSWORD });
    expect(studentLogin.status).toBe(200);
    const studentUser = { headers: { Authorization: `Bearer ${studentLogin.body.data.accessToken}` } };
    const staleScan = await request(app).post('/api/education/attendance/scan/dynamic').set(studentUser.headers).send({ token: qr1.body.data.token });
    expect(staleScan.status).toBe(401);
    expect(staleScan.body.code).toBe('ATTENDANCE_QR_ROTATED');
    const validScan = await request(app).post('/api/education/attendance/scan/dynamic').set(studentUser.headers).send({ token: qr2.body.data.token });
    expect(validScan.status).toBe(200);
    expect(validScan.body.data.duplicate).toBe(false);
    const duplicate = await request(app).post('/api/education/attendance/scan/dynamic').set(studentUser.headers).send({ token: qr2.body.data.token });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.duplicate).toBe(true);
    const history = await request(app).get('/api/education/attendance/me/history').set(studentUser.headers);
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
  });
});
