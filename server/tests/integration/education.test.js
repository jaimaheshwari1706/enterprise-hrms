const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const {
  User, Tenant, TenantMembership, ProductEntitlement,
  Campus, AcademicYear, Student, SchoolClass, Section,
} = require('../../src/models');
const { hashPassword } = require('../../src/utils/password');
const { runWithTenant } = require('../../src/utils/tenantScope');

const PASSWORD = 'Education@123';
const SCHOOL_TENANT_ID = () => new mongoose.Types.ObjectId();

beforeAll(async () => connectTestDB());
afterAll(async () => disconnectTestDB());
afterEach(async () => clearTestDB());

async function createEducationTenant({ name = 'Northview School', type = 'SCHOOL', products = ['EDUCATION'] } = {}) {
  const _id = SCHOOL_TENANT_ID();
  await Tenant.collection.insertOne({
    _id, name, slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(_id).slice(-6)}`,
    type, status: 'ACTIVE', products, isDefault: false, createdAt: new Date(), updatedAt: new Date(),
  });
  await ProductEntitlement.create({
    tenantId: _id,
    productCode: 'EDUCATION',
    status: 'ACTIVE',
    planCode: 'EDUCATION_PRO',
    payloadHash: 'a'.repeat(64),
    features: [{ code: 'ACADEMIC_MANAGEMENT', enabled: true }],
    limits: { campuses: 5, students: 1000, staff: 100 },
  });
  return Tenant.findById(_id);
}

async function createInstitutionUser(tenant, { email = 'admin@northview.test', role = 'INSTITUTION_ADMIN' } = {}) {
  const user = await User.create({
    email,
    passwordHash: await hashPassword(PASSWORD),
    role: 'EMPLOYEE', // legacy global field is never used for authorization
    isActive: true,
  });
  await TenantMembership.create({ user: user._id, tenant: tenant._id, role, status: 'ACTIVE', source: 'ADMIN' });
  return user;
}

async function login(email = 'admin@northview.test') {
  return request(app).post('/api/auth/login').send({ email, password: PASSWORD });
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

describe('Education Management API', () => {
  it('allows an Education-only institution to login and blocks HRMS endpoints', async () => {
    const tenant = await createEducationTenant();
    await createInstitutionUser(tenant);
    const session = await login();
    expect(session.status).toBe(200);
    expect(session.body.data.user.tenant.type).toBe('SCHOOL');
    expect(session.body.data.user.role).toBe('INSTITUTION_ADMIN');

    const overview = await request(app).get('/api/education/overview').set(auth(session.body.data.accessToken));
    expect(overview.status).toBe(200);
    expect(overview.body.data.institution.type).toBe('SCHOOL');

    const employees = await request(app).get('/api/employees').set(auth(session.body.data.accessToken));
    expect(employees.status).toBe(403);
    expect(employees.body.code).toBe('PRODUCT_NOT_ENABLED');
  });

  it('creates a school campus, academic year, class, section, student and enrollment', async () => {
    const tenant = await createEducationTenant();
    await createInstitutionUser(tenant);
    const session = await login();
    const headers = auth(session.body.data.accessToken);

    const campusResponse = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Main Campus', code: 'MAIN' });
    expect(campusResponse.status).toBe(201);
    const campusId = campusResponse.body.data._id;

    const malicious = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Injected', code: 'INJ', tenantId: new mongoose.Types.ObjectId().toString() });
    expect(malicious.status).toBe(422);
    expect(await Campus.countDocuments({ name: 'Injected' })).toBe(0);

    const yearResponse = await request(app).post('/api/education/academic-years').set(headers).send({
      name: '2026-27', code: 'AY2026', startDate: '2026-04-01', endDate: '2027-03-31',
    });
    expect(yearResponse.status).toBe(201);
    const yearId = yearResponse.body.data._id;

    const classResponse = await request(app).post('/api/education/school/classes').set(headers).send({ name: 'Class 10', code: 'CLASS10', level: '10' });
    expect(classResponse.status).toBe(201);
    const classId = classResponse.body.data._id;

    const sectionResponse = await request(app).post('/api/education/school/sections').set(headers).send({
      campus: campusId, academicYear: yearId, schoolClass: classId, name: 'A', capacity: '40',
    });
    expect(sectionResponse.status).toBe(201);
    const sectionId = sectionResponse.body.data._id;

    const schoolSubjectResponse = await request(app).post('/api/education/school/subjects').set(headers).send({
      name: 'Mathematics', code: 'MATH10', schoolClass: classId, subjectType: 'CORE', credits: 5,
    });
    expect(schoolSubjectResponse.status).toBe(201);
    expect(schoolSubjectResponse.body.data.schoolClass).toBe(classId);
    expect(schoolSubjectResponse.body.data.program).toBeNull();

    const schoolSubjects = await request(app).get(`/api/education/school/subjects?schoolClass=${classId}`).set(headers);
    expect(schoolSubjects.status).toBe(200);
    expect(schoolSubjects.body.data).toHaveLength(1);

    const studentResponse = await request(app).post('/api/education/students').set(headers).send({
      admissionNo: 'ADM-001', firstName: 'Asha', lastName: 'Sharma', admissionDate: '2026-06-01',
      dateOfBirth: '', campus: campusId, guardian: { name: 'Parent', phone: '9999999999' },
    });
    expect(studentResponse.status).toBe(201);
    const studentId = studentResponse.body.data._id;

    const enrollmentResponse = await request(app).post('/api/education/enrollments').set(headers).send({
      student: studentId, academicYear: yearId, campus: campusId,
      class: classId, section: sectionId, rollNumber: '01', enrolledOn: '',
    });
    expect(enrollmentResponse.status).toBe(201);
    expect(enrollmentResponse.body.data.level).toBe('SCHOOL');
    expect(await Student.countDocuments({ tenantId: tenant._id })).toBe(1);
  });



  it('enforces school section capacity when concurrent enrollment writes are serialized', async () => {
    const tenant = await createEducationTenant({ name: 'Capacity School' });
    await createInstitutionUser(tenant, { email: 'capacity-admin@school.test' });
    const session = await login('capacity-admin@school.test');
    const headers = auth(session.body.data.accessToken);

    const campus = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Main Campus', code: 'MAIN' });
    const year = await request(app).post('/api/education/academic-years').set(headers).send({
      name: '2026-27', code: 'AY2026', startDate: '2026-04-01', endDate: '2027-03-31',
    });
    const schoolClass = await request(app).post('/api/education/school/classes').set(headers).send({ name: 'Class 1', code: 'CLASS1' });
    const section = await request(app).post('/api/education/school/sections').set(headers).send({
      campus: campus.body.data._id, academicYear: year.body.data._id, schoolClass: schoolClass.body.data._id, name: 'A', capacity: 1,
    });
    expect(section.status).toBe(201);

    const firstStudent = await request(app).post('/api/education/students').set(headers).send({
      admissionNo: 'CAP-001', firstName: 'First', admissionDate: '2026-04-01', campus: campus.body.data._id,
    });
    const secondStudent = await request(app).post('/api/education/students').set(headers).send({
      admissionNo: 'CAP-002', firstName: 'Second', admissionDate: '2026-04-01', campus: campus.body.data._id,
    });

    const firstEnrollment = await request(app).post('/api/education/enrollments').set(headers).send({
      student: firstStudent.body.data._id, academicYear: year.body.data._id, campus: campus.body.data._id,
      class: schoolClass.body.data._id, section: section.body.data._id, rollNumber: '01',
    });
    expect(firstEnrollment.status).toBe(201);

    const secondEnrollment = await request(app).post('/api/education/enrollments').set(headers).send({
      student: secondStudent.body.data._id, academicYear: year.body.data._id, campus: campus.body.data._id,
      class: schoolClass.body.data._id, section: section.body.data._id, rollNumber: '02',
    });
    expect(secondEnrollment.status).toBe(409);
    expect(secondEnrollment.body.code).toBe('SECTION_CAPACITY_REACHED');
  });

  it('creates college departments, programs, subjects and semester enrollments', async () => {
    const tenant = await createEducationTenant({ name: 'Riverside College', type: 'COLLEGE' });
    await createInstitutionUser(tenant, { email: 'college-admin@riverside.test' });
    const session = await login('college-admin@riverside.test');
    const headers = auth(session.body.data.accessToken);

    const campus = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Central Campus', code: 'CENTRAL' });
    expect(campus.status).toBe(201);
    const campusId = campus.body.data._id;

    const year = await request(app).post('/api/education/academic-years').set(headers).send({
      name: '2026-27', code: 'AY2026', startDate: '2026-06-01', endDate: '2027-05-31',
    });
    expect(year.status).toBe(201);

    const department = await request(app).post('/api/education/college/departments').set(headers).send({
      campus: campusId, name: 'Computer Science', code: 'CSE',
    });
    expect(department.status).toBe(201);

    const program = await request(app).post('/api/education/college/programs').set(headers).send({
      campus: campusId, department: department.body.data._id, name: 'Bachelor of Computer Applications',
      code: 'BCA', award: 'BCA', durationSemesters: 6,
    });
    expect(program.status).toBe(201);

    const subject = await request(app).post('/api/education/college/subjects').set(headers).send({
      name: 'Data Structures', code: 'DSA', program: program.body.data._id, semester: 3, credits: 4,
    });
    expect(subject.status).toBe(201);

    const student = await request(app).post('/api/education/students').set(headers).send({
      admissionNo: 'RIV-001', firstName: 'Aarav', admissionDate: '2026-06-10', campus: campusId,
    });
    expect(student.status).toBe(201);

    const enrollment = await request(app).post('/api/education/enrollments').set(headers).send({
      student: student.body.data._id, academicYear: year.body.data._id, campus: campusId,
      department: department.body.data._id, program: program.body.data._id, semester: 3, rollNumber: 'BCA-003',
    });
    expect(enrollment.status).toBe(201);
    expect(enrollment.body.data.level).toBe('COLLEGE');

    const filteredSubjects = await request(app).get(`/api/education/college/subjects?program=${program.body.data._id}&semester=3`).set(headers);
    expect(filteredSubjects.status).toBe(200);
    expect(filteredSubjects.body.data).toHaveLength(1);

    const shrinkProgram = await request(app).patch(`/api/education/college/programs/${program.body.data._id}`).set(headers).send({ durationSemesters: 2 });
    expect(shrinkProgram.status).toBe(409);
    expect(shrinkProgram.body.code).toBe('PROGRAM_DURATION_IN_USE');
  });

  it('blocks changing a student campus while the student has an active enrollment', async () => {
    const tenant = await createEducationTenant({ name: 'Transfer Control School' });
    await createInstitutionUser(tenant, { email: 'transfer-admin@school.test' });
    const session = await login('transfer-admin@school.test');
    const headers = auth(session.body.data.accessToken);

    const campusA = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Campus A', code: 'CAMP-A' });
    const campusB = await request(app).post('/api/education/campuses').set(headers).send({ name: 'Campus B', code: 'CAMP-B' });
    const year = await request(app).post('/api/education/academic-years').set(headers).send({ name: '2026-27', code: 'AY2026', startDate: '2026-04-01', endDate: '2027-03-31' });
    const schoolClass = await request(app).post('/api/education/school/classes').set(headers).send({ name: 'Class 8', code: 'CLASS8' });
    const section = await request(app).post('/api/education/school/sections').set(headers).send({
      campus: campusA.body.data._id, academicYear: year.body.data._id, schoolClass: schoolClass.body.data._id, name: 'A',
    });
    const student = await request(app).post('/api/education/students').set(headers).send({
      admissionNo: 'TR-001', firstName: 'Meera', admissionDate: '2026-04-05', campus: campusA.body.data._id,
    });
    const enrollment = await request(app).post('/api/education/enrollments').set(headers).send({
      student: student.body.data._id, academicYear: year.body.data._id, campus: campusA.body.data._id,
      class: schoolClass.body.data._id, section: section.body.data._id,
    });
    expect(enrollment.status).toBe(201);

    const transfer = await request(app).patch(`/api/education/students/${student.body.data._id}`).set(headers).send({ campus: campusB.body.data._id });
    expect(transfer.status).toBe(409);
    expect(transfer.body.code).toBe('STUDENT_TRANSFER_REQUIRED');
  });

  it('does not allow a member to read student or enrollment PII unless they are institution administration', async () => {
    const tenant = await createEducationTenant();
    await createInstitutionUser(tenant, { email: 'faculty@northview.test', role: 'FACULTY' });
    const session = await login('faculty@northview.test');
    const headers = auth(session.body.data.accessToken);

    const students = await request(app).get('/api/education/students').set(headers);
    const enrollments = await request(app).get('/api/education/enrollments').set(headers);
    expect(students.status).toBe(403);
    expect(enrollments.status).toBe(403);

    const overview = await request(app).get('/api/education/overview').set(headers);
    expect(overview.status).toBe(200);
    expect(overview.body.data.recentStudents).toEqual([]);
  });


  it('allows Student and Parent memberships to view only the privacy-safe overview', async () => {
    const tenant = await createEducationTenant();
    await createInstitutionUser(tenant, { email: 'student@northview.test', role: 'STUDENT' });
    const session = await login('student@northview.test');
    const headers = auth(session.body.data.accessToken);

    const overview = await request(app).get('/api/education/overview').set(headers);
    expect(overview.status).toBe(200);
    expect(overview.body.data.recentStudents).toEqual([]);

    const students = await request(app).get('/api/education/students').set(headers);
    expect(students.status).toBe(403);
    const campus = await request(app).get('/api/education/campuses').set(headers);
    expect(campus.status).toBe(403);
  });

  it('requires the academic-management feature entitlement', async () => {
    const tenant = await createEducationTenant({ name: 'No Academic Feature School' });
    await ProductEntitlement.updateOne(
      { tenantId: tenant._id, productCode: 'EDUCATION' },
      { $set: { features: [{ code: 'QR_ATTENDANCE', enabled: true }] } }
    );
    await createInstitutionUser(tenant, { email: 'no-feature@northview.test' });
    const session = await login('no-feature@northview.test');
    const response = await request(app).get('/api/education/overview').set(auth(session.body.data.accessToken));
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FEATURE_NOT_ENTITLED');
  });

  it('does not expose a student belonging to another tenant by ID', async () => {
    const tenantA = await createEducationTenant({ name: 'School A' });
    const tenantB = await createEducationTenant({ name: 'School B' });
    await createInstitutionUser(tenantA, { email: 'a@school.test' });
    const headers = auth((await login('a@school.test')).body.data.accessToken);

    const foreignStudent = await runWithTenant(tenantB._id, () => Student.create({
      admissionNo: 'FOREIGN-001', firstName: 'Private', admissionDate: new Date('2026-04-01'), campus: new mongoose.Types.ObjectId(),
    }));
    const response = await request(app).get(`/api/education/students/${foreignStudent._id}`).set(headers);
    expect(response.status).toBe(404);
  });
});
