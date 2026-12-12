const mongoose = require('mongoose');
const {
  TenantMembership,
  Campus,
  AcademicYear,
  Student,
  Faculty,
  SchoolClass,
  Section,
  EducationDepartment,
  Program,
  Subject,
  Enrollment,
} = require('../../src/models');
const validation = require('../../src/validations/education.validation');

const oid = () => new mongoose.Types.ObjectId();

function indexNamed(Model, name) {
  const entry = Model.schema.indexes().find(([, options]) => options.name === name);
  return entry ? { keys: entry[0], options: entry[1] } : null;
}

describe('Education model schemas', () => {
  it('keeps institution roles tenant-scoped and does not add a platform role', () => {
    expect(TenantMembership.ROLES).toEqual([
      'SUPER_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE',
      'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY',
      'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT', 'PARENT',
    ]);
    expect(TenantMembership.ROLES).not.toContain('PLATFORM_SUPER_ADMIN');
  });

  it('declares tenant-scoped unique codes for campuses and academic years', () => {
    expect(indexNamed(Campus, 'campus_tenant_code_unique').keys).toEqual({ tenantId: 1, code: 1 });
    expect(indexNamed(Campus, 'campus_tenant_code_unique').options.unique).toBe(true);
    expect(indexNamed(AcademicYear, 'academic_year_tenant_code_unique').keys).toEqual({ tenantId: 1, code: 1 });
    expect(indexNamed(AcademicYear, 'academic_year_one_current_per_tenant').options.partialFilterExpression).toEqual({ status: 'CURRENT' });
  });

  it('declares tenant-scoped education indexes for students, faculty, classes and sections', () => {
    expect(indexNamed(Student, 'student_tenant_admission_no_unique').keys).toEqual({ tenantId: 1, admissionNo: 1 });
    expect(indexNamed(Faculty, 'faculty_tenant_code_unique').keys).toEqual({ tenantId: 1, facultyCode: 1 });
    expect(indexNamed(SchoolClass, 'school_class_tenant_code_unique').keys).toEqual({ tenantId: 1, code: 1 });
    expect(indexNamed(Section, 'section_tenant_year_class_name_unique').options.unique).toBe(true);
  });

  it('allows two distinct roll-number namespaces for school sections and college programs', () => {
    const school = indexNamed(Enrollment, 'enrollment_school_roll_unique');
    const college = indexNamed(Enrollment, 'enrollment_college_roll_unique');
    expect(school.keys).toEqual({ tenantId: 1, academicYear: 1, class: 1, section: 1, rollNumber: 1 });
    expect(school.options.partialFilterExpression.level).toBe('SCHOOL');
    expect(college.keys).toEqual({ tenantId: 1, academicYear: 1, program: 1, semester: 1, rollNumber: 1 });
    expect(college.options.partialFilterExpression.level).toBe('COLLEGE');
  });

  it('rejects reversed academic-year date ranges', async () => {
    const year = new AcademicYear({
      name: '2026-27', code: 'AY2026', startDate: new Date('2027-04-01'), endDate: new Date('2027-03-31'),
    });
    await expect(year.validate()).rejects.toHaveProperty('errors.endDate');
  });

  it('requires a subject to belong to exactly one school class or college program', async () => {
    const missing = new Subject({ name: 'Mathematics', code: 'MATH' });
    await expect(missing.validate()).rejects.toHaveProperty('errors.schoolClass');

    const both = new Subject({ name: 'Mathematics', code: 'MATH', schoolClass: oid(), program: oid(), semester: 1 });
    await expect(both.validate()).rejects.toHaveProperty('errors.program');
  });

  it('requires college subjects to have a semester and school subjects not to have one', async () => {
    const collegeSubject = new Subject({ name: 'Data Structures', code: 'DS', program: oid() });
    await expect(collegeSubject.validate()).rejects.toHaveProperty('errors.semester');

    const schoolSubject = new Subject({ name: 'Science', code: 'SCI', schoolClass: oid(), semester: 2 });
    await expect(schoolSubject.validate()).rejects.toHaveProperty('errors.semester');
  });

  it('enforces school and college enrollment structures at model level', async () => {
    const invalidSchool = new Enrollment({ level: 'SCHOOL', student: oid(), academicYear: oid(), campus: oid() });
    await expect(invalidSchool.validate()).rejects.toHaveProperty('errors.class');

    const invalidCollege = new Enrollment({ level: 'COLLEGE', student: oid(), academicYear: oid(), campus: oid(), class: oid(), section: oid() });
    await expect(invalidCollege.validate()).rejects.toHaveProperty('errors.program');
  });

  it('accepts blank optional date inputs and converts them to an empty value for controller normalization', () => {
    const student = validation.studentCreate.safeParse({
      admissionNo: 'ADM-001', firstName: 'Asha', admissionDate: '2026-06-01', campus: oid().toString(), dateOfBirth: '',
    });
    expect(student.success).toBe(true);

    const enrollment = validation.enrollmentCreate.safeParse({
      student: oid().toString(), academicYear: oid().toString(), campus: oid().toString(),
      class: oid().toString(), section: oid().toString(), enrolledOn: '',
    });
    expect(enrollment.success).toBe(true);
  });
});
