const mongoose = require('mongoose');
const {
  AcademicYear, Campus, Student, Faculty, SchoolClass, Section, Program, Subject,
  Enrollment, FacultyAssignment, EducationAttendanceSession, EducationAttendanceRecord,
  EducationTimetableEntry, AttendanceCorrectionRequest,
} = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const { withTenantLock } = require('../services/membershipService');

const ADMIN_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const TIMETABLE_READ_ROLES = [...ADMIN_ROLES, 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT'];
const PRESENT_STATUSES = ['PRESENT', 'LATE', 'ON_DUTY'];
const EXCUSED_STATUSES = ['EXCUSED', 'MEDICAL'];

function isAdmin(req) { return ADMIN_ROLES.includes(req.role); }
function validId(value) { return mongoose.Types.ObjectId.isValid(value); }
function objectId(value, label) {
  if (!validId(value)) throw new ApiError(422, `${label} is invalid`, null, 'VALIDATION_ERROR');
  return new mongoose.Types.ObjectId(value);
}
function toMinutes(value, label) {
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(String(value || ''));
  if (!match) throw new ApiError(422, `${label} must use HH:mm (24-hour) format`, null, 'VALIDATION_ERROR');
  return Number(match[1]) * 60 + Number(match[2]);
}
function dateOnly(value, label) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!value || Number.isNaN(date.getTime())) throw new ApiError(422, `${label} is invalid`, null, 'VALIDATION_ERROR');
  return date;
}
function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}
function attendancePercentage(attendedSessions, totalSessions, excusedSessions) {
  const eligibleSessions = Math.max(0, totalSessions - excusedSessions);
  return eligibleSessions ? Math.round((attendedSessions / eligibleSessions) * 1000) / 10 : null;
}
async function audit(req, action, entityType, entityId, description) {
  await logAction({ user: req.user, tenantId: req.tenantId, action, entityType, entityId, description, ip: req.ip });
}
async function assertHodProgramAccess(req, programId) {
  if (req.role !== 'HOD') return;
  if (!req.faculty?.department) throw new ApiError(403, 'HOD profile must be linked to a department', null, 'HOD_DEPARTMENT_SCOPE');
  const program = await Program.findOne({ _id: programId, department: req.faculty.department });
  if (!program) throw new ApiError(403, 'This program is outside your department', null, 'HOD_DEPARTMENT_SCOPE');
}

async function validateTimetablePayload(req, body) {
  const level = req.tenant.type;
  if (req.role === 'HOD' && level !== 'COLLEGE') throw new ApiError(403, 'HOD timetable management is available only for college tenants');
  const academicYearId = objectId(body.academicYear, 'Academic year');
  const campusId = objectId(body.campus, 'Campus');
  const subjectId = objectId(body.subject, 'Subject');
  const facultyId = objectId(body.faculty, 'Faculty');
  const [academicYear, campus, faculty, subject] = await Promise.all([
    AcademicYear.findOne({ _id: academicYearId, status: { $in: ['CURRENT', 'PLANNED'] } }),
    Campus.findOne({ _id: campusId, status: 'ACTIVE' }),
    Faculty.findOne({ _id: facultyId, campus: campusId, status: 'ACTIVE' }),
    Subject.findOne({ _id: subjectId, status: 'ACTIVE' }),
  ]);
  if (!academicYear || !campus || !faculty || !subject) throw new ApiError(422, 'Academic year, campus, faculty and subject must be active institution records');

  const startMinute = toMinutes(body.startTime, 'Start time');
  const endMinute = toMinutes(body.endTime, 'End time');
  if (endMinute <= startMinute) throw new ApiError(422, 'End time must be after start time');
  const effectiveFrom = body.effectiveFrom ? dateOnly(body.effectiveFrom, 'Effective-from date') : new Date(academicYear.startDate);
  const effectiveUntil = body.effectiveUntil ? dateOnly(body.effectiveUntil, 'Effective-until date') : new Date(academicYear.endDate);
  if (effectiveFrom < new Date(academicYear.startDate) || effectiveUntil > new Date(academicYear.endDate) || effectiveUntil < effectiveFrom) {
    throw new ApiError(422, 'Timetable effective dates must fall inside the selected academic year');
  }

  const payload = {
    academicYear: academicYearId, campus: campusId, level,
    dayOfWeek: Number(body.dayOfWeek), startMinute, endMinute,
    subject: subjectId, faculty: facultyId, room: String(body.room || '').trim().toUpperCase(),
    effectiveFrom, effectiveUntil, notes: body.notes || '', createdBy: req.user._id,
  };

  let assignmentFilter;
  if (level === 'SCHOOL') {
    payload.schoolClass = objectId(body.schoolClass, 'Class');
    payload.section = objectId(body.section, 'Section');
    const [schoolClass, section] = await Promise.all([
      SchoolClass.findOne({ _id: payload.schoolClass, status: 'ACTIVE' }),
      Section.findOne({ _id: payload.section, campus: campusId, academicYear: academicYearId, schoolClass: payload.schoolClass, status: 'ACTIVE' }),
    ]);
    if (!schoolClass || !section || String(subject.schoolClass) !== String(schoolClass._id)) {
      throw new ApiError(422, 'Class, section and subject do not match the selected campus and academic year');
    }
    assignmentFilter = { faculty: facultyId, academicYear: academicYearId, campus: campusId, level, subject: subjectId, schoolClass: payload.schoolClass, $or: [{ section: payload.section }, { section: null }] };
  } else {
    payload.program = objectId(body.program, 'Program');
    payload.semester = Number(body.semester);
    const program = await Program.findOne({ _id: payload.program, campus: campusId, status: 'ACTIVE' });
    if (!program || payload.semester < 1 || payload.semester > program.durationSemesters || String(subject.program) !== String(program._id) || Number(subject.semester) !== payload.semester || String(faculty.department || '') !== String(program.department)) {
      throw new ApiError(422, 'Program, semester, subject and faculty department do not match');
    }
    if (req.role === 'HOD') await assertHodProgramAccess(req, program._id);
    assignmentFilter = { faculty: facultyId, academicYear: academicYearId, campus: campusId, level, subject: subjectId, program: payload.program, semester: payload.semester };
  }
  const assignment = await FacultyAssignment.findOne({ ...assignmentFilter, status: 'ACTIVE' });
  if (!assignment) throw new ApiError(403, 'Faculty is not assigned to this subject and class/program', null, 'FACULTY_ASSIGNMENT_REQUIRED');
  return payload;
}

async function assertNoTimetableConflict(payload, excludeId = null) {
  const common = {
    dayOfWeek: payload.dayOfWeek,
    status: 'ACTIVE',
    effectiveFrom: { $lte: payload.effectiveUntil },
    effectiveUntil: { $gte: payload.effectiveFrom },
    startMinute: { $lt: payload.endMinute },
    endMinute: { $gt: payload.startMinute },
  };
  if (excludeId) common._id = { $ne: excludeId };
  // Faculty and rooms are institution-wide resources: detect conflicts even
  // when two academic-year date ranges happen to overlap.
  const facultyConflict = await EducationTimetableEntry.exists({ ...common, faculty: payload.faculty });
  if (facultyConflict) throw new ApiError(409, 'This faculty member already has a class during the selected time', null, 'TIMETABLE_FACULTY_CONFLICT');

  const campusScope = { ...common, campus: payload.campus, academicYear: payload.academicYear };
  const cohortScope = payload.level === 'SCHOOL'
    ? { level: 'SCHOOL', schoolClass: payload.schoolClass, section: payload.section }
    : { level: 'COLLEGE', program: payload.program, semester: payload.semester };
  const cohortConflict = await EducationTimetableEntry.exists({ ...campusScope, ...cohortScope });
  if (cohortConflict) throw new ApiError(409, 'This class/section or program/semester already has a timetable entry during the selected time', null, 'TIMETABLE_COHORT_CONFLICT');

  if (payload.room) {
    const roomConflict = await EducationTimetableEntry.exists({ ...common, campus: payload.campus, room: payload.room });
    if (roomConflict) throw new ApiError(409, 'This room is already booked during the selected time', null, 'TIMETABLE_ROOM_CONFLICT');
  }
}

const listTimetable = asyncHandler(async (req, res) => {
  const filter = { status: 'ACTIVE' };
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  else { const currentYear = await AcademicYear.findOne({ status: 'CURRENT' }).select('_id') || await AcademicYear.findOne({}).sort({ endDate: -1 }).select('_id'); if (!currentYear) return ok(res, { message: 'No academic year is configured', data: [] }); filter.academicYear = currentYear._id; }
  if (req.query.dayOfWeek !== undefined) filter.dayOfWeek = Number(req.query.dayOfWeek);
  if (req.role === 'STUDENT') {
    if (!req.membership?.student) throw new ApiError(403, 'A linked student account is required');
    const enrollment = await Enrollment.findOne({ student: req.membership.student, status: 'ENROLLED', ...(filter.academicYear ? { academicYear: filter.academicYear } : {}) }).sort({ enrolledOn: -1 });
    if (!enrollment) return ok(res, { message: 'No active enrollment found', data: [] });
    if (enrollment.level === 'SCHOOL') Object.assign(filter, { level: 'SCHOOL', schoolClass: enrollment.class, section: enrollment.section });
    else Object.assign(filter, { level: 'COLLEGE', program: enrollment.program, semester: enrollment.semester });
  } else if (req.role === 'HOD') {
    if (req.tenant.type !== 'COLLEGE' || !req.faculty?.department) throw new ApiError(403, 'HOD timetable access requires a linked college department');
    const programs = await Program.find({ department: req.faculty.department }).distinct('_id');
    filter.program = { $in: programs };
  } else if (!isAdmin(req)) {
    if (!req.membership?.faculty) throw new ApiError(403, 'A linked faculty profile is required');
    filter.faculty = req.membership.faculty;
  }
  const data = await EducationTimetableEntry.find(filter).sort({ dayOfWeek: 1, startMinute: 1 }).limit(500)
    .populate('subject', 'name code').populate('faculty', 'facultyCode firstName lastName')
    .populate('campus', 'name code').populate('schoolClass', 'name code').populate('section', 'name')
    .populate('program', 'name code').populate('academicYear', 'name code').lean();
  return ok(res, { message: 'Timetable fetched', data });
});

const createTimetableEntry = asyncHandler(async (req, res) => {
  const payload = await validateTimetablePayload(req, req.body);
  const entry = await withTenantLock(req.tenantId, async () => {
    await assertNoTimetableConflict(payload);
    return EducationTimetableEntry.create(payload);
  });
  await audit(req, 'CREATE_EDUCATION_TIMETABLE_ENTRY', 'EducationTimetableEntry', entry._id, 'Created academic timetable entry');
  return created(res, { message: 'Timetable entry created', data: entry });
});

const updateTimetableStatus = asyncHandler(async (req, res) => {
  const entry = await EducationTimetableEntry.findById(req.params.id);
  if (!entry) throw new ApiError(404, 'Timetable entry not found');
  if (req.role === 'HOD') {
    if (entry.level !== 'COLLEGE') throw new ApiError(403, 'HOD can manage only college timetable entries');
    await assertHodProgramAccess(req, entry.program);
  }
  const updated = await withTenantLock(req.tenantId, async () => {
    if (req.body.status === 'ACTIVE' && entry.status !== 'ACTIVE') await assertNoTimetableConflict(entry, entry._id);
    entry.status = req.body.status;
    await entry.save();
    return entry;
  });
  await audit(req, 'UPDATE_EDUCATION_TIMETABLE_ENTRY', 'EducationTimetableEntry', updated._id, `Changed timetable entry status to ${updated.status}`);
  return ok(res, { message: 'Timetable entry updated', data: updated });
});

async function assertCorrectionAccess(req, correction) {
  if (isAdmin(req)) return;
  const session = await EducationAttendanceSession.findById(correction.session);
  if (!session) throw new ApiError(404, 'Attendance session not found');
  if (req.role === 'HOD') {
    if (session.level !== 'COLLEGE') throw new ApiError(403, 'This request is outside your department');
    await assertHodProgramAccess(req, session.program);
    return;
  }
  if (req.membership?.faculty && String(session.faculty) === String(req.membership.faculty)) return;
  throw new ApiError(403, 'You cannot access this attendance correction request', null, 'ATTENDANCE_CORRECTION_FORBIDDEN');
}

const listCorrectionRequests = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.role === 'STUDENT') {
    if (!req.membership?.student) throw new ApiError(403, 'A linked student account is required');
    filter.student = req.membership.student;
  } else if (!isAdmin(req)) {
    let sessions;
    if (req.role === 'HOD') {
      if (!req.faculty?.department) throw new ApiError(403, 'HOD profile must be linked to a department');
      const programs = await Program.find({ department: req.faculty.department }).distinct('_id');
      sessions = await EducationAttendanceSession.find({ program: { $in: programs } }).distinct('_id');
    } else {
      if (!req.membership?.faculty) throw new ApiError(403, 'A linked faculty profile is required');
      sessions = await EducationAttendanceSession.find({ faculty: req.membership.faculty }).distinct('_id');
    }
    filter.session = { $in: sessions };
  }
  const data = await AttendanceCorrectionRequest.find(filter).sort({ createdAt: -1 }).limit(250)
    .populate('student', 'admissionNo firstName lastName')
    .populate('requestedBy', 'firstName lastName email')
    .populate({ path: 'session', select: 'sessionDate subject faculty level', populate: [{ path: 'subject', select: 'name code' }, { path: 'faculty', select: 'firstName lastName facultyCode' }] })
    .populate('record', 'status method markedAt').lean();
  return ok(res, { message: 'Attendance correction requests fetched', data });
});

const createCorrectionRequest = asyncHandler(async (req, res) => {
  const record = await EducationAttendanceRecord.findById(req.params.recordId);
  if (!record) throw new ApiError(404, 'Attendance record not found');
  const session = await EducationAttendanceSession.findById(record.session);
  if (!session || !['CLOSED', 'PUBLISHED'].includes(session.status)) throw new ApiError(409, 'Attendance can be corrected only after the session is closed');
  if (req.role === 'STUDENT') {
    if (!req.membership?.student || String(record.student) !== String(req.membership.student)) throw new ApiError(403, 'You can request a correction only for your own attendance');
  } else if (!isAdmin(req)) {
    if (req.role === 'HOD') await assertHodProgramAccess(req, session.program);
    else if (!req.membership?.faculty || String(session.faculty) !== String(req.membership.faculty)) throw new ApiError(403, 'You are not assigned to this attendance session');
  }
  if (record.status === req.body.requestedStatus) throw new ApiError(422, 'Requested status is already recorded');
  try {
    const request = await withTenantLock(req.tenantId, async () => {
      const existingPending = await AttendanceCorrectionRequest.exists({ record: record._id, status: 'PENDING' });
      if (existingPending) throw new ApiError(409, 'A pending correction request already exists for this attendance record', null, 'ATTENDANCE_CORRECTION_PENDING');
      return AttendanceCorrectionRequest.create({
        record: record._id, session: session._id, student: record.student,
        currentStatus: record.status, requestedStatus: req.body.requestedStatus,
        reason: req.body.reason, requestedBy: req.user._id,
        requesterRole: isAdmin(req) ? 'ADMIN' : req.role,
      });
    });
    await audit(req, 'REQUEST_ATTENDANCE_CORRECTION', 'AttendanceCorrectionRequest', request._id, 'Submitted attendance correction request');
    return created(res, { message: 'Attendance correction request submitted for review', data: request });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'A pending correction request already exists for this attendance record', null, 'ATTENDANCE_CORRECTION_PENDING');
    throw error;
  }
});

const reviewCorrectionRequest = asyncHandler(async (req, res) => {
  const request = await AttendanceCorrectionRequest.findById(req.params.id);
  if (!request) throw new ApiError(404, 'Attendance correction request not found');
  if (!isAdmin(req)) await assertCorrectionAccess(req, request);
  if (request.status !== 'PENDING') throw new ApiError(409, 'Only pending correction requests can be reviewed');

  const nextStatus = req.body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  const reviewed = await withTenantLock(req.tenantId, async () => {
    const pending = await AttendanceCorrectionRequest.findOne({ _id: request._id, status: 'PENDING' });
    if (!pending) throw new ApiError(409, 'This correction request has already been reviewed');
    if (nextStatus === 'APPROVED') {
      const currentRecord = await EducationAttendanceRecord.findOne({ _id: pending.record, status: pending.currentStatus });
      if (!currentRecord) throw new ApiError(409, 'Attendance record changed after this request was submitted; refresh and reconcile it before reviewing', null, 'ATTENDANCE_CORRECTION_RECORD_CHANGED');
    }
    const result = await AttendanceCorrectionRequest.findOneAndUpdate(
      { _id: pending._id, status: 'PENDING' },
      { $set: { status: nextStatus, reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: req.body.reviewNote || '' } },
      { new: true }
    );
    if (!result) throw new ApiError(409, 'This correction request has already been reviewed');
    if (nextStatus === 'APPROVED') {
      const updatedRecord = await EducationAttendanceRecord.findOneAndUpdate(
        { _id: pending.record, status: pending.currentStatus },
        { $set: {
          status: pending.requestedStatus,
          correction: { correctedAt: new Date(), correctedBy: req.user._id, previousStatus: pending.currentStatus, reason: pending.reason },
          remarks: pending.reason,
        } },
        { new: true, runValidators: true }
      );
      if (!updatedRecord) {
        await AttendanceCorrectionRequest.updateOne({ _id: result._id, status: 'APPROVED' }, { $set: { status: 'PENDING', reviewedBy: null, reviewedAt: null, reviewNote: '' } });
        throw new ApiError(409, 'Attendance record changed while the request was being reviewed; no correction was applied', null, 'ATTENDANCE_CORRECTION_RECORD_CHANGED');
      }
    }
    return result;
  });
  await audit(req, `${nextStatus}_ATTENDANCE_CORRECTION`, 'AttendanceCorrectionRequest', request._id, `${nextStatus.toLowerCase()} attendance correction request`);
  return ok(res, { message: nextStatus === 'APPROVED' ? 'Correction approved and attendance updated' : 'Correction request rejected', data: reviewed });
});

const attendanceReport = asyncHandler(async (req, res) => {
  const yearRecord = req.query.academicYear
    ? await AcademicYear.findById(objectId(req.query.academicYear, 'Academic year'))
    : await AcademicYear.findOne({ status: 'CURRENT' }) || await AcademicYear.findOne({}).sort({ endDate: -1 });
  if (req.query.academicYear && !yearRecord) throw new ApiError(404, 'Academic year not found');
  if (!yearRecord) return ok(res, { message: 'No academic year is configured', data: { summary: { sessionCount: 0, studentCount: 0, lowAttendanceCount: 0, averageAttendance: null }, rows: [], minimumPercentage: req.query.minimumPercentage ?? 75 } });
  const academicYear = yearRecord._id;
  const minimumPercentage = req.query.minimumPercentage === undefined ? 75 : Number(req.query.minimumPercentage);
  const sessionFilter = { academicYear, status: 'PUBLISHED' };
  if (req.role === 'STUDENT') {
    if (!req.membership?.student) throw new ApiError(403, 'A linked student account is required');
  } else if (req.role === 'HOD') {
    if (!req.faculty?.department) throw new ApiError(403, 'HOD profile must be linked to a department');
    const programs = await Program.find({ department: req.faculty.department }).distinct('_id');
    sessionFilter.program = { $in: programs };
  } else if (!isAdmin(req)) {
    if (!req.membership?.faculty) throw new ApiError(403, 'A linked faculty profile is required');
    sessionFilter.faculty = req.membership.faculty;
  }
  const sessions = await EducationAttendanceSession.find(sessionFilter).select('_id').lean();
  const sessionIds = sessions.map((session) => session._id);
  if (!sessionIds.length) return ok(res, { message: 'Attendance report fetched', data: { summary: { sessionCount: 0, studentCount: 0, lowAttendanceCount: 0, averageAttendance: null }, rows: [], minimumPercentage } });

  const recordMatch = { session: { $in: sessionIds } };
  if (req.role === 'STUDENT') recordMatch.student = req.membership.student;
  const grouped = await EducationAttendanceRecord.aggregate([
    { $match: recordMatch },
    { $group: {
      _id: '$student',
      totalSessions: { $sum: 1 },
      attendedSessions: { $sum: { $cond: [{ $in: ['$status', PRESENT_STATUSES] }, 1, 0] } },
      excusedSessions: { $sum: { $cond: [{ $in: ['$status', EXCUSED_STATUSES] }, 1, 0] } },
      absentSessions: { $sum: { $cond: [{ $eq: ['$status', 'ABSENT'] }, 1, 0] } },
    } },
    { $sort: { attendedSessions: 1, totalSessions: -1 } },
  ]);
  const studentIds = grouped.map((row) => row._id);
  const students = await Student.find({ _id: { $in: studentIds } }).select('admissionNo firstName lastName campus').lean();
  const studentMap = new Map(students.map((student) => [String(student._id), student]));
  const rows = grouped.map((row) => {
    const eligibleSessions = Math.max(0, row.totalSessions - row.excusedSessions);
    const percentage = attendancePercentage(row.attendedSessions, row.totalSessions, row.excusedSessions);
    return {
      student: studentMap.get(String(row._id)) || { _id: row._id },
      totalSessions: row.totalSessions,
      attendedSessions: row.attendedSessions,
      absentSessions: row.absentSessions,
      excusedSessions: row.excusedSessions,
      eligibleSessions,
      attendancePercentage: percentage,
      belowThreshold: percentage !== null && percentage < minimumPercentage,
    };
  }).filter((row) => row.student?._id);
  rows.sort((left, right) => (left.attendancePercentage ?? Number.POSITIVE_INFINITY) - (right.attendancePercentage ?? Number.POSITIVE_INFINITY));
  const percentages = rows.map((row) => row.attendancePercentage).filter((value) => value !== null);
  const lowAttendanceCount = rows.filter((row) => row.belowThreshold).length;
  const averageAttendance = percentages.length ? Math.round((percentages.reduce((sum, value) => sum + value, 0) / percentages.length) * 10) / 10 : null;
  return ok(res, {
    message: 'Attendance report fetched',
    data: {
      summary: { sessionCount: sessionIds.length, studentCount: rows.length, lowAttendanceCount, averageAttendance },
      rows: rows.filter((row) => row.attendancePercentage === null || row.attendancePercentage < minimumPercentage || req.query.includeAll === 'true'),
      minimumPercentage,
      calculation: 'Attendance % = (PRESENT + LATE + ON_DUTY) / (all published records - EXCUSED - MEDICAL) × 100. ABSENT remains in the denominator.',
    },
  });
});

module.exports = {
  listTimetable, createTimetableEntry, updateTimetableStatus,
  listCorrectionRequests, createCorrectionRequest, reviewCorrectionRequest,
  attendanceReport,
  _helpers: { toMinutes, rangesOverlap, attendancePercentage },
};
