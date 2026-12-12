const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const {
  AcademicYear, Campus, Student, Faculty, SchoolClass, Section, Program, Subject,
  Enrollment, FacultyAssignment, EducationAttendanceSession, EducationAttendanceRecord,
  StudentQrCredential, User, TenantMembership,
} = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const { withTenantLock } = require('../services/membershipService');
const tenantBulkWrite = require('../utils/tenantBulkWrite');
const { hashToken } = require('../utils/tokens');
const env = require('../config/env');

const ADMIN_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const DYNAMIC_QR_TTL_SECONDS = 30;

function qrSecret() {
  const base = process.env.EDUCATION_QR_SECRET || env.jwt.accessSecret;
  if (!base || String(base).length < 32) throw new ApiError(503, 'Education QR signing secret is not configured', null, 'QR_SERVICE_NOT_CONFIGURED');
  return crypto.createHmac('sha256', base).update('education-attendance-qr:v1').digest('hex');
}
function isAdmin(req) { return ADMIN_ROLES.includes(req.role); }
function isId(value) { return mongoose.Types.ObjectId.isValid(value); }
function requireObjectId(value, label) {
  if (!isId(value)) throw new ApiError(422, `${label} is invalid`, null, 'VALIDATION_ERROR');
  return new mongoose.Types.ObjectId(value);
}
function attendanceScope(session) {
  return session.level === 'SCHOOL'
    ? { academicYear: session.academicYear, campus: session.campus, level: 'SCHOOL', class: session.schoolClass, section: session.section, status: 'ENROLLED' }
    : { academicYear: session.academicYear, campus: session.campus, level: 'COLLEGE', program: session.program, semester: session.semester, status: 'ENROLLED' };
}
async function getSession(id, { populate = false } = {}) {
  let query = EducationAttendanceSession.findById(id);
  if (populate) query = query.populate('subject', 'name code').populate('faculty', 'firstName lastName facultyCode').populate('campus', 'name code').populate('schoolClass', 'name code').populate('section', 'name').populate('program', 'name code').populate('academicYear', 'name code');
  const session = await query;
  if (!session) throw new ApiError(404, 'Attendance session not found', null, 'ATTENDANCE_SESSION_NOT_FOUND');
  return session;
}
async function assertSessionAccess(req, session) {
  if (isAdmin(req)) return;
  if (req.role === 'HOD' && req.faculty?.department && session.level === 'COLLEGE') {
    const program = await Program.findOne({ _id: session.program, department: req.faculty.department });
    if (program) return;
  }
  if (!req.membership?.faculty || String(session.faculty) !== String(req.membership.faculty)) {
    throw new ApiError(403, 'You are not assigned to this attendance session', null, 'ATTENDANCE_SESSION_FORBIDDEN');
  }
}

async function withOpenSessionLock(sessionId, work) {
  const owner = crypto.randomUUID();
  const now = new Date();
  const lock = await EducationAttendanceSession.findOneAndUpdate(
    { _id: sessionId, status: 'OPEN', $or: [
      { operationLockExpiresAt: null },
      { operationLockExpiresAt: { $exists: false } },
      { operationLockExpiresAt: { $lte: now } },
    ] },
    { $set: { operationLockOwner: owner, operationLockExpiresAt: new Date(now.getTime() + 60000) } },
    { new: true }
  ).select('_id');
  if (!lock) throw new ApiError(409, 'Attendance session is not open or is processing another scan. Retry shortly.', null, 'ATTENDANCE_SESSION_BUSY');
  try {
    return await work();
  } finally {
    await EducationAttendanceSession.updateOne(
      { _id: sessionId, operationLockOwner: owner },
      { $set: { operationLockOwner: null, operationLockExpiresAt: null } }
    );
  }
}

async function writeAudit(req, action, entityType, entityId, description) {
  await logAction({ user: req.user, tenantId: req.tenantId, action, entityType, entityId, description, ip: req.ip });
}
async function upsertAttendance({ session, enrollment, status, method, req, remarks = '' }) {
  const filter = { session: session._id, student: enrollment.student };
  const existed = Boolean(await EducationAttendanceRecord.exists(filter));
  let record;
  let racedDuplicate = false;
  try {
    record = await EducationAttendanceRecord.findOneAndUpdate(
      filter,
      { $setOnInsert: {
        session: session._id, student: enrollment.student, enrollment: enrollment._id,
        status, method, markedAt: new Date(), markedBy: req.user?._id || null,
        markedByFaculty: req.membership?.faculty || null, remarks,
      } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    racedDuplicate = true;
    record = await EducationAttendanceRecord.findOne(filter);
  }
  return { record, duplicate: existed || racedDuplicate };
}
async function findEnrolledStudent(session, studentId) {
  const enrollment = await Enrollment.findOne({ ...attendanceScope(session), student: studentId });
  if (!enrollment) throw new ApiError(403, 'Student is not enrolled in this session class or subject', null, 'STUDENT_NOT_ENROLLED');
  const student = await Student.findOne({ _id: studentId, status: 'ACTIVE' });
  if (!student) throw new ApiError(403, 'Student is inactive', null, 'STUDENT_INACTIVE');
  return enrollment;
}

const listAssignments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.faculty) filter.faculty = req.query.faculty;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.status) filter.status = req.query.status;
  if (req.role === 'HOD' && req.faculty?.department) {
    const programs = await Program.find({ department: req.faculty.department }).distinct('_id');
    filter.program = { $in: programs };
  } else if (!isAdmin(req)) filter.faculty = req.membership?.faculty || null;
  const data = await FacultyAssignment.find(filter).sort({ createdAt: -1 }).limit(200)
    .populate('faculty', 'facultyCode firstName lastName').populate('academicYear', 'name code')
    .populate('subject', 'name code').populate('campus', 'name code')
    .populate('schoolClass', 'name code').populate('section', 'name').populate('program', 'name code').lean();
  return ok(res, { message: 'Faculty assignments fetched', data });
});

const createAssignment = asyncHandler(async (req, res) => {
  const level = req.tenant.type;
  if (req.role === 'HOD' && level !== 'COLLEGE') throw new ApiError(403, 'HOD attendance assignments are available only in college tenants');
  const facultyId = requireObjectId(req.body.faculty, 'Faculty');
  const yearId = requireObjectId(req.body.academicYear, 'Academic year');
  const campusId = requireObjectId(req.body.campus, 'Campus');
  const subjectId = requireObjectId(req.body.subject, 'Subject');
  const [faculty, year, campus, subject] = await Promise.all([
    Faculty.findOne({ _id: facultyId, status: 'ACTIVE' }),
    AcademicYear.findOne({ _id: yearId, status: { $in: ['CURRENT', 'PLANNED'] } }),
    Campus.findOne({ _id: campusId, status: 'ACTIVE' }),
    Subject.findOne({ _id: subjectId, status: 'ACTIVE' }),
  ]);
  if (!faculty || !year || !campus || !subject) throw new ApiError(422, 'Faculty, academic year, campus and subject must be active records in this institution');
  const payload = { faculty: facultyId, academicYear: yearId, campus: campusId, level, subject: subjectId, assignedBy: req.user._id };
  if (level === 'SCHOOL') {
    payload.schoolClass = requireObjectId(req.body.schoolClass, 'Class');
    payload.section = req.body.section ? requireObjectId(req.body.section, 'Section') : null;
    if (String(subject.schoolClass) !== String(payload.schoolClass)) throw new ApiError(422, 'Subject does not belong to the selected class');
    if (payload.section) {
      const section = await Section.findOne({ _id: payload.section, schoolClass: payload.schoolClass, campus: campusId, academicYear: yearId, status: 'ACTIVE' });
      if (!section) throw new ApiError(422, 'Section does not match the selected class, campus and academic year');
    }
  } else {
    payload.program = requireObjectId(req.body.program, 'Program');
    payload.semester = Number(req.body.semester);
    if (String(subject.program) !== String(payload.program) || Number(subject.semester) !== payload.semester) throw new ApiError(422, 'Subject does not match the selected program and semester');
    const program = await Program.findOne({ _id: payload.program, campus: campusId, status: 'ACTIVE' });
    if (!program || payload.semester < 1 || payload.semester > program.durationSemesters) throw new ApiError(422, 'Program or semester is invalid');
    if (String(faculty.department || '') !== String(program.department)) throw new ApiError(422, 'Faculty must belong to the selected program department');
    if (req.role === 'HOD' && String(program.department) !== String(req.faculty?.department || '')) {
      throw new ApiError(403, 'HOD can assign faculty only within their own department', null, 'HOD_DEPARTMENT_SCOPE');
    }
  }
  try {
    const assignment = await FacultyAssignment.create(payload);
    await writeAudit(req, 'CREATE_FACULTY_ASSIGNMENT', 'FacultyAssignment', assignment._id, `Assigned faculty ${faculty.facultyCode} to ${subject.code}`);
    return created(res, { message: 'Faculty assignment created', data: assignment });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'This faculty assignment already exists', null, 'FACULTY_ASSIGNMENT_DUPLICATE');
    throw err;
  }
});

const updateAssignmentStatus = asyncHandler(async (req, res) => {
  const assignment = await FacultyAssignment.findById(req.params.id);
  if (!assignment) throw new ApiError(404, 'Faculty assignment not found');
  if (req.role === 'HOD') {
    if (req.tenant.type !== 'COLLEGE' || !req.faculty?.department || !assignment.program) throw new ApiError(403, 'HOD can manage assignments only within their college department');
    const program = await Program.findOne({ _id: assignment.program, department: req.faculty.department });
    if (!program) throw new ApiError(403, 'This assignment is outside your department', null, 'HOD_DEPARTMENT_SCOPE');
  }
  assignment.status = req.body.status;
  await assignment.save();
  await writeAudit(req, 'UPDATE_FACULTY_ASSIGNMENT', 'FacultyAssignment', assignment._id, `Changed assignment status to ${assignment.status}`);
  return ok(res, { message: 'Faculty assignment updated', data: assignment });
});

const listSessions = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.date) {
    const start = new Date(`${req.query.date}T00:00:00.000Z`);
    const end = new Date(start); end.setUTCDate(end.getUTCDate() + 1);
    filter.sessionDate = { $gte: start, $lt: end };
  }
  if (req.role === 'HOD' && req.faculty?.department) {
    const programs = await Program.find({ department: req.faculty.department }).distinct('_id');
    filter.program = { $in: programs };
  } else if (!isAdmin(req)) filter.faculty = req.membership?.faculty || null;
  const data = await EducationAttendanceSession.find(filter).sort({ sessionDate: -1, startsAt: -1 }).limit(100)
    .populate('subject', 'name code').populate('faculty', 'facultyCode firstName lastName')
    .populate('campus', 'name code').populate('schoolClass', 'name code').populate('section', 'name')
    .populate('program', 'name code').populate('academicYear', 'name code').lean();
  return ok(res, { message: 'Attendance sessions fetched', data });
});

const createSession = asyncHandler(async (req, res) => {
  const level = req.tenant.type;
  const academicYear = requireObjectId(req.body.academicYear, 'Academic year');
  const campus = requireObjectId(req.body.campus, 'Campus');
  const subject = requireObjectId(req.body.subject, 'Subject');
  const faculty = isAdmin(req) ? requireObjectId(req.body.faculty, 'Faculty') : requireObjectId(req.membership?.faculty, 'Your faculty profile');
  const yearDoc = await AcademicYear.findOne({ _id: academicYear, status: 'CURRENT' });
  const campusDoc = await Campus.findOne({ _id: campus, status: 'ACTIVE' });
  const facultyDoc = await Faculty.findOne({ _id: faculty, status: 'ACTIVE', campus });
  const subjectDoc = await Subject.findOne({ _id: subject, status: 'ACTIVE' });
  if (!yearDoc || !campusDoc || !facultyDoc || !subjectDoc) throw new ApiError(422, 'Current academic year, active campus, faculty and subject are required');
  const sessionDay = req.body.sessionDate;
  if (new Date(`${sessionDay}T00:00:00.000Z`) < yearDoc.startDate || new Date(`${sessionDay}T00:00:00.000Z`) > yearDoc.endDate) throw new ApiError(422, 'Session date must fall within the selected academic year');
  if (req.body.startsAt.slice(0, 10) !== sessionDay || req.body.endsAt.slice(0, 10) !== sessionDay || new Date(req.body.endsAt) <= new Date(req.body.startsAt)) throw new ApiError(422, 'Session start and end must be on the selected date, with end after start');
  const payload = { academicYear, campus, subject, faculty, level, createdBy: req.user._id, sessionDate: new Date(`${req.body.sessionDate}T00:00:00.000Z`), startsAt: new Date(req.body.startsAt), endsAt: new Date(req.body.endsAt), method: req.body.method || (level === 'SCHOOL' ? 'ID_CARD_QR' : 'DYNAMIC_QR'), notes: req.body.notes || '' };
  let assignmentFilter;
  if (level === 'SCHOOL') {
    payload.schoolClass = requireObjectId(req.body.schoolClass, 'Class');
    payload.section = requireObjectId(req.body.section, 'Section');
    const [schoolClass, section] = await Promise.all([
      SchoolClass.findOne({ _id: payload.schoolClass, status: 'ACTIVE' }),
      Section.findOne({ _id: payload.section, campus, academicYear, schoolClass: payload.schoolClass, status: 'ACTIVE' }),
    ]);
    if (!schoolClass || !section || String(subjectDoc.schoolClass) !== String(schoolClass._id)) throw new ApiError(422, 'Class, section and subject do not match');
    if (!['ID_CARD_QR', 'MANUAL'].includes(payload.method)) throw new ApiError(422, 'School sessions support ID_CARD_QR or MANUAL');
    assignmentFilter = { faculty, academicYear, campus, level, subject, schoolClass: payload.schoolClass, $or: [{ section: payload.section }, { section: null }] };
  } else {
    payload.program = requireObjectId(req.body.program, 'Program');
    payload.semester = Number(req.body.semester);
    const program = await Program.findOne({ _id: payload.program, campus, status: 'ACTIVE' });
    if (!program || String(subjectDoc.program) !== String(program._id) || Number(subjectDoc.semester) !== payload.semester || payload.semester > program.durationSemesters || String(facultyDoc.department || '') !== String(program.department)) throw new ApiError(422, 'Program, subject, semester and faculty department do not match');
    if (!['DYNAMIC_QR', 'MANUAL'].includes(payload.method)) throw new ApiError(422, 'College sessions support DYNAMIC_QR or MANUAL');
    assignmentFilter = { faculty, academicYear, campus, level, subject, program: payload.program, semester: payload.semester };
  }
  const assignment = await FacultyAssignment.findOne({ ...assignmentFilter, status: 'ACTIVE' });
  if (!assignment) throw new ApiError(403, 'Faculty is not assigned to this subject and class/program', null, 'FACULTY_ASSIGNMENT_REQUIRED');
  payload.assignment = assignment._id;
  const session = await EducationAttendanceSession.create(payload);
  await writeAudit(req, 'CREATE_EDUCATION_ATTENDANCE_SESSION', 'EducationAttendanceSession', session._id, `Created ${level} attendance session`);
  return created(res, { message: 'Attendance session created', data: session });
});

const openSession = asyncHandler(async (req, res) => {
  const session = await getSession(req.params.id);
  await assertSessionAccess(req, session);
  if (session.status !== 'DRAFT') throw new ApiError(409, 'Only draft sessions can be opened', null, 'SESSION_STATE_INVALID');
  const rosterCount = await Enrollment.countDocuments({ ...attendanceScope(session) });
  if (!rosterCount) throw new ApiError(409, 'No enrolled students are available for this session', null, 'EMPTY_ATTENDANCE_ROSTER');
  session.status = 'OPEN'; session.openedAt = new Date(); await session.save();
  await writeAudit(req, 'OPEN_EDUCATION_ATTENDANCE_SESSION', 'EducationAttendanceSession', session._id, `Opened session with ${rosterCount} enrolled students`);
  return ok(res, { message: 'Attendance session opened', data: { session, rosterCount } });
});

const issueStudentQr = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student || student.status !== 'ACTIVE') throw new ApiError(404, 'Active student not found');
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const result = await withTenantLock(req.tenantId, async () => {
    const current = await StudentQrCredential.findOne({ student: student._id, status: 'ACTIVE' });
    const version = (current?.version || 0) + 1;
    if (current) { current.status = 'REVOKED'; current.revokedAt = new Date(); await current.save(); }
    try {
      const credential = await StudentQrCredential.create({ student: student._id, tokenHash, version, issuedBy: req.user._id });
      return { credential, version };
    } catch (error) {
      if (current) { current.status = 'ACTIVE'; current.revokedAt = null; await current.save(); }
      throw error;
    }
  });
  await writeAudit(req, 'ISSUE_STUDENT_QR_CREDENTIAL', 'StudentQrCredential', result.credential._id, `Issued ID-card QR credential version ${result.version}`);
  return created(res, { message: 'Student QR credential issued. Copy it now; the raw token is not stored and cannot be shown again.', data: { student: { id: student._id, admissionNo: student.admissionNo, fullName: student.fullName }, credentialId: result.credential._id, version: result.version, qrPayload: token, issuedAt: result.credential.issuedAt } });
});


const linkStudentAccount = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.studentId, status: 'ACTIVE' });
  if (!student) throw new ApiError(404, 'Active student not found');
  const user = await User.findOne({ _id: req.body.userId, isActive: true });
  if (!user) throw new ApiError(404, 'Active login account not found');
  if (!student.email || student.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new ApiError(422, 'Student email and login account email must match before linking', null, 'STUDENT_ACCOUNT_EMAIL_MISMATCH');
  }
  const existingStudentLink = await TenantMembership.findOne({ tenant: req.tenantId, student: student._id });
  if (existingStudentLink && String(existingStudentLink.user) !== String(user._id)) {
    throw new ApiError(409, 'This student is already linked to another login account', null, 'STUDENT_ACCOUNT_ALREADY_LINKED');
  }
  let membership = await TenantMembership.findOne({ tenant: req.tenantId, user: user._id });
  if (membership) {
    if (membership.role !== 'STUDENT' || (membership.student && String(membership.student) !== String(student._id))) {
      throw new ApiError(409, 'This login already has a different membership in this institution', null, 'STUDENT_MEMBERSHIP_CONFLICT');
    }
    if (membership.status !== 'ACTIVE') throw new ApiError(409, 'Suspended or removed memberships must be reviewed and reactivated separately', null, 'STUDENT_MEMBERSHIP_INACTIVE');
    if (!membership.student) {
      membership.student = student._id;
      membership.sessionVersion += 1;
      await membership.save();
    }
  } else {
    try {
      membership = await TenantMembership.create({ user: user._id, tenant: req.tenantId, role: 'STUDENT', student: student._id, status: 'ACTIVE', source: 'ADMIN' });
    } catch (error) {
      if (error.code === 11000) throw new ApiError(409, 'This student or login was linked by another request. Refresh and review the membership.', null, 'STUDENT_ACCOUNT_LINK_CONFLICT');
      throw error;
    }
  }
  await writeAudit(req, 'LINK_STUDENT_LOGIN', 'Student', student._id, `Linked student login ${user.email}`);
  return ok(res, { message: 'Student login linked. The student can now sign in and scan college dynamic attendance QR codes.', data: { studentId: student._id, userId: user._id, membershipId: membership._id, role: membership.role } });
});

const revokeStudentQr = asyncHandler(async (req, res) => {
  const credential = await StudentQrCredential.findOne({ student: req.params.studentId, status: 'ACTIVE' });
  if (!credential) throw new ApiError(404, 'Active QR credential not found');
  credential.status = 'REVOKED'; credential.revokedAt = new Date(); await credential.save();
  await writeAudit(req, 'REVOKE_STUDENT_QR_CREDENTIAL', 'StudentQrCredential', credential._id, 'Revoked student ID-card QR credential');
  return ok(res, { message: 'Student QR credential revoked' });
});

const rotateDynamicQr = asyncHandler(async (req, res) => withOpenSessionLock(req.params.id, async () => {
  const session = await EducationAttendanceSession.findById(req.params.id).select('+currentChallengeHash +currentChallengeExpiresAt');
  if (!session) throw new ApiError(404, 'Attendance session not found');
  await assertSessionAccess(req, session);
  if (session.level !== 'COLLEGE' || session.method !== 'DYNAMIC_QR') throw new ApiError(409, 'Dynamic QR is available only for college dynamic-QR sessions');
  if (session.status !== 'OPEN') throw new ApiError(409, 'Attendance session must be open before generating QR');
  const challenge = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + DYNAMIC_QR_TTL_SECONDS * 1000);
  session.currentChallengeHash = hashToken(challenge);
  session.currentChallengeExpiresAt = expiresAt;
  await session.save();
  const token = jwt.sign({ typ: 'EDU_ATTENDANCE_QR', tid: String(req.tenantId), sid: String(session._id), ch: challenge }, qrSecret(), { expiresIn: DYNAMIC_QR_TTL_SECONDS, audience: 'education-attendance', issuer: 'enterprise-hrms' });
  return ok(res, { message: 'Dynamic attendance QR generated', data: { token, expiresAt, ttlSeconds: DYNAMIC_QR_TTL_SECONDS, sessionId: session._id } });
}));

const scanIdCard = asyncHandler(async (req, res) => withOpenSessionLock(req.body.sessionId, async () => {
  const session = await getSession(req.body.sessionId);
  await assertSessionAccess(req, session);
  if (session.level !== 'SCHOOL' || session.method !== 'ID_CARD_QR' || session.status !== 'OPEN') throw new ApiError(409, 'This is not an open school ID-card QR session');
  const rawToken = String(req.body.qrPayload || '');
  if (rawToken.length < 32 || rawToken.length > 200) throw new ApiError(422, 'Invalid student QR payload');
  const credential = await StudentQrCredential.findOne({ tokenHash: hashToken(rawToken), status: 'ACTIVE' });
  if (!credential) throw new ApiError(403, 'Student QR is invalid or revoked', null, 'STUDENT_QR_INVALID');
  const enrollment = await findEnrolledStudent(session, credential.student);
  const result = await upsertAttendance({ session, enrollment, status: 'PRESENT', method: 'ID_CARD_QR', req });
  if (!result.duplicate) await writeAudit(req, 'MARK_ATTENDANCE_ID_CARD_QR', 'EducationAttendanceRecord', result.record._id, 'Attendance marked using student ID-card QR');
  return ok(res, { message: result.duplicate ? 'Attendance was already recorded' : 'Attendance recorded', data: result });
}));

const scanDynamicQr = asyncHandler(async (req, res) => {
  if (req.role !== 'STUDENT' || !req.membership?.student) throw new ApiError(403, 'A linked student account is required to scan college attendance QR', null, 'STUDENT_ACCOUNT_REQUIRED');
  let payload;
  try { payload = jwt.verify(String(req.body.token || ''), qrSecret(), { audience: 'education-attendance', issuer: 'enterprise-hrms' }); }
  catch { throw new ApiError(401, 'Dynamic QR is expired or invalid', null, 'ATTENDANCE_QR_EXPIRED'); }
  if (payload.typ !== 'EDU_ATTENDANCE_QR' || String(payload.tid) !== String(req.tenantId)) throw new ApiError(403, 'QR belongs to another institution', null, 'ATTENDANCE_QR_TENANT_MISMATCH');
  return withOpenSessionLock(payload.sid, async () => {
  const session = await EducationAttendanceSession.findById(payload.sid).select('+currentChallengeHash +currentChallengeExpiresAt');
  if (!session || session.status !== 'OPEN' || session.method !== 'DYNAMIC_QR' || session.level !== 'COLLEGE') throw new ApiError(409, 'Attendance session is no longer open');
  if (!session.currentChallengeHash || session.currentChallengeExpiresAt <= new Date() || hashToken(String(payload.ch)) !== session.currentChallengeHash) throw new ApiError(401, 'This QR has rotated or expired. Scan the latest code.', null, 'ATTENDANCE_QR_ROTATED');
  const enrollment = await findEnrolledStudent(session, req.membership.student);
  const result = await upsertAttendance({ session, enrollment, status: 'PRESENT', method: 'DYNAMIC_QR', req });
  if (!result.duplicate) await writeAudit(req, 'MARK_ATTENDANCE_DYNAMIC_QR', 'EducationAttendanceRecord', result.record._id, 'Student attendance recorded using rotating dynamic QR');
  return ok(res, { message: result.duplicate ? 'Attendance was already recorded' : 'Attendance recorded', data: result   });
  });
});

const markManual = asyncHandler(async (req, res) => withOpenSessionLock(req.params.id, async () => {
  const session = await getSession(req.params.id);
  await assertSessionAccess(req, session);
  if (session.status !== 'OPEN') throw new ApiError(409, 'Manual attendance can only be marked while the session is open');
  const studentId = requireObjectId(req.body.studentId, 'Student');
  const enrollment = await findEnrolledStudent(session, studentId);
  const record = await EducationAttendanceRecord.findOneAndUpdate(
    { session: session._id, student: studentId },
    { $set: { status: req.body.status, method: 'MANUAL', markedAt: new Date(), markedBy: req.user._id, markedByFaculty: req.membership?.faculty || null, remarks: req.body.remarks || '' }, $setOnInsert: { enrollment: enrollment._id } },
    { new: true, upsert: true, runValidators: true }
  );
  await writeAudit(req, 'MARK_ATTENDANCE_MANUAL', 'EducationAttendanceRecord', record._id, `Manually marked attendance ${record.status}`);
  return ok(res, { message: 'Attendance updated', data: record });
}));

const listSessionRecords = asyncHandler(async (req, res) => {
  const session = await getSession(req.params.id);
  await assertSessionAccess(req, session);
  const records = await EducationAttendanceRecord.find({ session: session._id }).sort({ markedAt: -1 })
    .populate('student', 'admissionNo firstName lastName').populate('markedBy', 'firstName lastName email').lean();
  const roster = await Enrollment.find(attendanceScope(session)).populate('student', 'admissionNo firstName lastName').lean();
  const markedIds = new Set(records.map((record) => String(record.student?._id || record.student)));
  const unmarked = roster.filter((item) => !markedIds.has(String(item.student?._id || item.student))).map((item) => item.student);
  return ok(res, { message: 'Attendance records fetched', data: { session, records, unmarked, summary: { total: roster.length, marked: records.length, present: records.filter((r) => ['PRESENT', 'LATE', 'ON_DUTY'].includes(r.status)).length, absent: records.filter((r) => r.status === 'ABSENT').length, excused: records.filter((r) => ['EXCUSED', 'MEDICAL'].includes(r.status)).length } } });
});

const closeSession = asyncHandler(async (req, res) => withOpenSessionLock(req.params.id, async () => {
  const session = await getSession(req.params.id);
  await assertSessionAccess(req, session);
  if (session.status !== 'OPEN') throw new ApiError(409, 'Only open sessions can be closed');
  const roster = await Enrollment.find(attendanceScope(session)).select('_id student').lean();
  const operations = roster.map((enrollment) => ({ updateOne: { filter: { session: session._id, student: enrollment.student }, update: { $setOnInsert: { session: session._id, student: enrollment.student, enrollment: enrollment._id, status: 'ABSENT', method: 'SESSION_CLOSE', markedAt: new Date(), markedBy: req.user._id } }, upsert: true } }));
  if (operations.length) await tenantBulkWrite(EducationAttendanceRecord, operations, { ordered: false });
  session.status = 'CLOSED'; session.closedAt = new Date(); session.currentChallengeHash = null; session.currentChallengeExpiresAt = null; await session.save();
  await writeAudit(req, 'CLOSE_EDUCATION_ATTENDANCE_SESSION', 'EducationAttendanceSession', session._id, `Closed session and finalized ${roster.length} roster entries`);
  return ok(res, { message: 'Attendance session closed; unmarked students were recorded as absent', data: { sessionId: session._id, rosterCount: roster.length } });
}));

const publishSession = asyncHandler(async (req, res) => {
  const session = await getSession(req.params.id);
  if (!isAdmin(req)) throw new ApiError(403, 'Only institution administrators can publish attendance');
  if (session.status !== 'CLOSED') throw new ApiError(409, 'Only closed sessions can be published');
  session.status = 'PUBLISHED'; session.publishedAt = new Date(); await session.save();
  await writeAudit(req, 'PUBLISH_EDUCATION_ATTENDANCE', 'EducationAttendanceSession', session._id, 'Published attendance session');
  return ok(res, { message: 'Attendance published', data: session });
});

const studentHistory = asyncHandler(async (req, res) => {
  if (req.role !== 'STUDENT' || !req.membership?.student) throw new ApiError(403, 'A linked student account is required');
  const records = await EducationAttendanceRecord.find({ student: req.membership.student }).sort({ markedAt: -1 }).limit(100)
    .populate({ path: 'session', select: 'sessionDate startsAt endsAt subject campus level status', populate: [{ path: 'subject', select: 'name code' }, { path: 'campus', select: 'name code' }] }).lean();
  return ok(res, { message: 'Your attendance history fetched', data: records });
});

module.exports = {
  listAssignments, createAssignment, updateAssignmentStatus, linkStudentAccount,
  listSessions, createSession, openSession, closeSession, publishSession,
  issueStudentQr, revokeStudentQr, rotateDynamicQr, scanIdCard, scanDynamicQr,
  markManual, listSessionRecords, studentHistory,
};
