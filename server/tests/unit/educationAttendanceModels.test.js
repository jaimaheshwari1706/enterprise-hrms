const mongoose = require('mongoose');
const {
  FacultyAssignment, EducationAttendanceSession, EducationAttendanceRecord, StudentQrCredential,
} = require('../../src/models');

const oid = () => new mongoose.Types.ObjectId();
function indexNamed(Model, name) {
  return Model.schema.indexes().find(([, options]) => options.name === name);
}

describe('Education attendance schemas', () => {
  it('requires a valid school faculty assignment scope', () => {
    const assignment = new FacultyAssignment({
      faculty: oid(), academicYear: oid(), campus: oid(), level: 'SCHOOL', subject: oid(), assignedBy: oid(),
    });
    const error = assignment.validateSync();
    expect(error.errors.schoolClass).toBeDefined();
  });

  it('rejects mixed school and college assignment fields', () => {
    const assignment = new FacultyAssignment({
      faculty: oid(), academicYear: oid(), campus: oid(), level: 'SCHOOL', subject: oid(), assignedBy: oid(),
      schoolClass: oid(), program: oid(), semester: 1,
    });
    expect(assignment.validateSync().errors.level).toBeDefined();
  });

  it('requires school session class and section and disallows dynamic QR', () => {
    const session = new EducationAttendanceSession({
      academicYear: oid(), campus: oid(), level: 'SCHOOL', subject: oid(), faculty: oid(), assignment: oid(),
      sessionDate: new Date(), startsAt: new Date('2026-11-25T09:00:00Z'), endsAt: new Date('2026-11-25T10:00:00Z'),
      method: 'DYNAMIC_QR', createdBy: oid(),
    });
    const error = session.validateSync();
    expect(error.errors.section).toBeDefined();
    expect(error.errors.level).toBeDefined();
  });

  it('rejects college ID-card QR and requires program and semester', () => {
    const session = new EducationAttendanceSession({
      academicYear: oid(), campus: oid(), level: 'COLLEGE', subject: oid(), faculty: oid(), assignment: oid(),
      sessionDate: new Date(), startsAt: new Date('2026-11-25T09:00:00Z'), endsAt: new Date('2026-11-25T10:00:00Z'),
      method: 'ID_CARD_QR', createdBy: oid(),
    });
    const error = session.validateSync();
    expect(error.errors.program).toBeDefined();
    expect(error.errors.level).toBeDefined();
  });

  it('enforces one attendance record per student per session', () => {
    const index = indexNamed(EducationAttendanceRecord, 'education_attendance_session_student_unique');
    expect(index[1].unique).toBe(true);
    expect(index[0]).toEqual({ tenantId: 1, session: 1, student: 1 });
  });

  it('stores only a hash-backed active QR credential and allows one active credential per student', () => {
    const credential = new StudentQrCredential({ student: oid(), tokenHash: 'a'.repeat(64), issuedBy: oid() });
    expect(credential.validateSync()).toBeUndefined();
    const index = indexNamed(StudentQrCredential, 'student_qr_one_active_credential');
    expect(index[1].unique).toBe(true);
    expect(index[1].partialFilterExpression).toEqual({ status: 'ACTIVE' });
  });
});
