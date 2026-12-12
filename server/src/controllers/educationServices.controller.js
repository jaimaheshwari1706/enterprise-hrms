const mongoose = require('mongoose');
const {
  Student, AcademicYear, Campus, Subject, Enrollment, EducationAttendanceRecord,
  EducationAttendanceSession, GuardianStudentLink, EducationFeeInvoice, EducationFeePayment,
  EducationExam, EducationExamResult, User, TenantMembership, Section, Program, FacultyAssignment, EducationPaymentOrder,
} = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const { withTenantLock } = require('../services/membershipService');
const { notifyStudentAndGuardians } = require('../services/educationNotificationService');

const ADMIN_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const ACADEMIC_ADMINS = [...ADMIN_ROLES, 'HOD'];
const EXAM_MANAGERS = [...ACADEMIC_ADMINS, 'FACULTY'];
const EXAM_READ_ROLES = [...ACADEMIC_ADMINS, 'FACULTY', 'STUDENT', 'PARENT'];
const id = (value) => mongoose.Types.ObjectId.isValid(value);
const oid = (value, label) => {
  if (!id(value)) throw new ApiError(422, `${label} is invalid`, null, 'VALIDATION_ERROR');
  return new mongoose.Types.ObjectId(value);
};
async function audit(req, action, entityType, entityId, description) {
  await logAction({ user: req.user, tenantId: req.tenantId, action, entityType, entityId, description, ip: req.ip });
}
async function parentStudentIds(req) {
  const links = await GuardianStudentLink.find({ parentUser: req.user._id, status: 'ACTIVE' }).distinct('student');
  return links;
}
async function assertParentStudent(req, studentId) {
  const link = await GuardianStudentLink.findOne({ parentUser: req.user._id, student: studentId, status: 'ACTIVE' });
  if (!link) throw new ApiError(403, 'You are not linked to this student', null, 'PARENT_STUDENT_SCOPE');
}
function examCohortFilter(exam) {
  return exam.level === 'SCHOOL'
    ? { level: 'SCHOOL', class: exam.schoolClass, section: exam.section }
    : { level: 'COLLEGE', program: exam.program, semester: exam.semester };
}
function examAssignmentFilter(exam, facultyId) {
  return { faculty: facultyId, subject: exam.subject, academicYear: exam.academicYear, level: exam.level, status: 'ACTIVE', ...(exam.level === 'SCHOOL' ? { schoolClass: exam.schoolClass, $or: [{ section: exam.section }, { section: null }] } : { program: exam.program, semester: exam.semester }) };
}

// A parent account must already exist and its email must match the guardian
// email recorded on the student's profile. This endpoint never creates login
// credentials or upgrades an existing non-parent membership.
const linkGuardian = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.studentId);
  if (!student) throw new ApiError(404, 'Student not found');
  const guardianEmail = String(student.guardian?.email || '').trim().toLowerCase();
  if (!guardianEmail) throw new ApiError(422, 'Add the guardian email to the student profile before linking a parent account');
  const parentUser = await User.findOne({ email: guardianEmail, isActive: true }).select('_id email');
  if (!parentUser) throw new ApiError(404, 'No active login exists for the guardian email. Create the account through your approved account onboarding process first.');
  let membership = await TenantMembership.findOne({ user: parentUser._id, tenant: req.tenantId });
  if (membership && (membership.role !== 'PARENT' || membership.status !== 'ACTIVE')) {
    throw new ApiError(409, 'The guardian login already has a different or inactive role in this institution');
  }
  if (!membership) {
    membership = await TenantMembership.create({ user: parentUser._id, tenant: req.tenantId, role: 'PARENT', source: 'ADMIN', status: 'ACTIVE' });
  }
  const existing = await GuardianStudentLink.findOne({ parentUser: parentUser._id, student: student._id });
  if (existing?.status === 'ACTIVE') return ok(res, { message: 'Guardian is already linked', data: existing });
  const link = existing || new GuardianStudentLink({ parentUser: parentUser._id, student: student._id, linkedBy: req.user._id });
  link.relationship = student.guardian?.relationship || 'GUARDIAN';
  link.status = 'ACTIVE'; link.linkedBy = req.user._id; link.linkedAt = new Date(); link.revokedAt = null;
  await link.save();
  await audit(req, 'LINK_EDUCATION_GUARDIAN', 'GuardianStudentLink', link._id, `Linked guardian account to student ${student.admissionNo}`);
  return created(res, { message: 'Guardian linked successfully', data: { link, parentEmail: parentUser.email } });
});

const revokeGuardian = asyncHandler(async (req, res) => {
  const link = await GuardianStudentLink.findById(req.params.id);
  if (!link) throw new ApiError(404, 'Guardian link not found');
  link.status = 'REVOKED'; link.revokedAt = new Date(); await link.save();
  await audit(req, 'REVOKE_EDUCATION_GUARDIAN', 'GuardianStudentLink', link._id, 'Revoked guardian access to student');
  return ok(res, { message: 'Guardian access revoked', data: link });
});

const parentChildren = asyncHandler(async (req, res) => {
  const links = await GuardianStudentLink.find({ parentUser: req.user._id, status: 'ACTIVE' })
    .populate({ path: 'student', select: 'admissionNo firstName lastName campus status', populate: { path: 'campus', select: 'name code' } }).lean();
  return ok(res, { message: 'Linked children fetched', data: links.filter((x) => x.student).map((x) => ({ ...x.student, relationship: x.relationship })) });
});

const listFeeInvoices = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.role === 'PARENT') filter.student = { $in: await parentStudentIds(req) };
  else if (req.role === 'STUDENT') {
    if (!req.membership?.student) throw new ApiError(403, 'A linked student account is required');
    filter.student = req.membership.student;
  } else if (req.query.student) filter.student = oid(req.query.student, 'Student');
  if (req.query.academicYear) filter.academicYear = oid(req.query.academicYear, 'Academic year');
  const data = await EducationFeeInvoice.find(filter).sort({ dueDate: -1 }).limit(500)
    .populate('student', 'admissionNo firstName lastName').populate('academicYear', 'name code').lean();
  return ok(res, { message: 'Fee invoices fetched', data });
});

const createFeeInvoice = asyncHandler(async (req, res) => {
  const student = await Student.findById(oid(req.body.student, 'Student'));
  const year = await AcademicYear.findById(oid(req.body.academicYear, 'Academic year'));
  const campus = await Campus.findById(oid(req.body.campus, 'Campus'));
  if (!student || !year || !campus || String(student.campus) !== String(campus._id)) throw new ApiError(422, 'Student, academic year and campus must be valid institution records');
  const enrollment = await Enrollment.findOne({ student: student._id, academicYear: year._id, campus: campus._id, status: 'ENROLLED' });
  if (!enrollment) throw new ApiError(422, 'Student must have an active enrollment at the selected campus and academic year');
  const lines = req.body.lines.map((line) => ({ title: line.title, amount: Number(line.amount) }));
  const totalAmount = lines.reduce((sum, line) => sum + Math.round(line.amount * 100), 0) / 100;
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) throw new ApiError(422, 'Invoice total must be greater than zero');
  let invoice;
  try { invoice = await EducationFeeInvoice.create({ invoiceNumber: req.body.invoiceNumber, student: student._id, academicYear: year._id, campus: campus._id, lines, totalAmount, dueDate: new Date(`${req.body.dueDate}T00:00:00.000Z`), notes: req.body.notes || '', createdBy: req.user._id }); }
  catch (error) { if (error.code === 11000) throw new ApiError(409, 'Invoice number already exists in this institution', null, 'FEE_INVOICE_DUPLICATE'); throw error; }
  await audit(req, 'CREATE_EDUCATION_FEE_INVOICE', 'EducationFeeInvoice', invoice._id, `Created fee invoice ${invoice.invoiceNumber}`);
  await notifyStudentAndGuardians({ tenantId: req.tenantId, studentId: student._id, type: 'FEES', title: 'New fee invoice', message: `Invoice ${invoice.invoiceNumber} has been generated. Please review the due date and outstanding balance in the portal.`, link: '/education/finance', dedupeKey: `fee-invoice:${invoice._id}` });
  return created(res, { message: 'Fee invoice created', data: invoice });
});

const recordFeePayment = asyncHandler(async (req, res) => {
  const invoiceId = oid(req.params.id, 'Invoice');
  const result = await withTenantLock(req.tenantId, async () => {
    const invoice = await EducationFeeInvoice.findById(invoiceId);
    if (!invoice || invoice.status === 'VOID') throw new ApiError(404, 'Active fee invoice not found');
    const pendingOnlineOrder = await EducationPaymentOrder.exists({ invoice: invoice._id, status: 'CREATED' });
    if (pendingOnlineOrder) throw new ApiError(409, 'An online checkout is pending for this invoice. Complete or fail that checkout before recording an offline payment.');
    const balance = Math.round((invoice.totalAmount - invoice.paidAmount) * 100) / 100;
    const amount = Math.round(Number(req.body.amount) * 100) / 100;
    if (amount > balance + 0.001) throw new ApiError(422, 'Payment cannot exceed the outstanding balance');
    const payment = await EducationFeePayment.create({ invoice: invoice._id, student: invoice.student, amount, method: req.body.method, reference: req.body.reference || '', receivedAt: req.body.receivedAt ? new Date(req.body.receivedAt) : new Date(), receivedBy: req.user._id, notes: req.body.notes || '' });
    invoice.paidAmount = Math.round((invoice.paidAmount + amount) * 100) / 100;
    invoice.status = invoice.paidAmount >= invoice.totalAmount ? 'PAID' : 'PARTIAL';
    await invoice.save();
    return { invoice, payment };
  });
  await audit(req, 'RECORD_EDUCATION_FEE_PAYMENT', 'EducationFeePayment', result.payment._id, `Recorded ${result.payment.amount} against invoice ${result.invoice.invoiceNumber}`);
  await notifyStudentAndGuardians({ tenantId: req.tenantId, studentId: result.invoice.student, type: 'FEES', title: 'Fee payment recorded', message: `A payment of ₹${Number(result.payment.amount).toFixed(2)} has been recorded against invoice ${result.invoice.invoiceNumber}.`, link: '/education/finance', dedupeKey: `fee-payment:${result.payment._id}` });
  return created(res, { message: 'Payment recorded', data: result });
});

const listFeePayments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.role === 'PARENT' || req.role === 'STUDENT') {
    const students = req.role === 'PARENT' ? await parentStudentIds(req) : [req.membership?.student].filter(Boolean);
    filter.student = { $in: students };
  } else if (req.query.invoice) filter.invoice = oid(req.query.invoice, 'Invoice');
  const data = await EducationFeePayment.find(filter).sort({ receivedAt: -1 }).limit(500).populate('invoice', 'invoiceNumber totalAmount').populate('student', 'admissionNo firstName lastName').lean();
  return ok(res, { message: 'Fee payments fetched', data });
});

const listExams = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.role === 'PARENT' || req.role === 'STUDENT') {
    const students = req.role === 'PARENT' ? await parentStudentIds(req) : [req.membership?.student].filter(Boolean);
    const enrollments = await Enrollment.find({ student: { $in: students }, status: 'ENROLLED' }).lean();
    const cohortFilters = enrollments.map((e) => e.level === 'SCHOOL'
      ? { level: 'SCHOOL', schoolClass: e.class, section: e.section, academicYear: e.academicYear }
      : { level: 'COLLEGE', program: e.program, semester: e.semester, academicYear: e.academicYear });
    if (!cohortFilters.length) return ok(res, { message: 'No active enrollments found', data: [] });
    filter.$or = cohortFilters;
    filter.status = 'PUBLISHED';
  } else {
    if (req.query.academicYear) filter.academicYear = oid(req.query.academicYear, 'Academic year');
    if (req.role === 'HOD') {
      const programs = await Program.find({ department: req.faculty?.department }).distinct('_id');
      filter.program = { $in: programs };
    }
    if (req.role === 'FACULTY') {
      const assignments = await FacultyAssignment.find({ faculty: req.membership?.faculty, status: 'ACTIVE' }).lean();
      const scopes = assignments.map((a) => a.level === 'SCHOOL'
        ? { academicYear: a.academicYear, level: 'SCHOOL', schoolClass: a.schoolClass, ...(a.section ? { section: a.section } : {}) }
        : { academicYear: a.academicYear, level: 'COLLEGE', program: a.program, semester: a.semester });
      if (!scopes.length) return ok(res, { message: 'No active faculty assignments found', data: [] });
      filter.$or = scopes;
    }
  }
  const data = await EducationExam.find(filter).sort({ examDate: -1 }).limit(500).populate('subject', 'name code').populate('academicYear', 'name code').populate('schoolClass', 'name').populate('section', 'name').populate('program', 'name').lean();
  return ok(res, { message: 'Exams fetched', data });
});

const createExam = asyncHandler(async (req, res) => {
  const subject = await Subject.findById(oid(req.body.subject, 'Subject'));
  const year = await AcademicYear.findById(oid(req.body.academicYear, 'Academic year'));
  const campus = await Campus.findById(oid(req.body.campus, 'Campus'));
  if (!subject || subject.status !== 'ACTIVE' || !year || !campus) throw new ApiError(422, 'An active subject, academic year and campus are required');
  const payload = { ...req.body, subject: subject._id, academicYear: year._id, campus: campus._id, examDate: new Date(`${req.body.examDate}T00:00:00.000Z`), createdBy: req.user._id };
  if (req.tenant.type === 'SCHOOL') {
    payload.level = 'SCHOOL'; payload.schoolClass = oid(req.body.schoolClass, 'Class'); payload.section = oid(req.body.section, 'Section'); payload.program = null; payload.semester = null;
    const section = await Section.findOne({ _id: payload.section, schoolClass: payload.schoolClass, campus: campus._id, academicYear: year._id, status: 'ACTIVE' });
    if (String(subject.schoolClass) !== String(payload.schoolClass) || !section) throw new ApiError(422, 'Subject, class, section, campus and academic year do not match');
  } else {
    payload.level = 'COLLEGE'; payload.program = oid(req.body.program, 'Program'); payload.semester = Number(req.body.semester); payload.schoolClass = null; payload.section = null;
    const program = await Program.findOne({ _id: payload.program, campus: campus._id, status: 'ACTIVE' });
    if (!program || payload.semester < 1 || payload.semester > program.durationSemesters || String(subject.program) !== String(payload.program) || Number(subject.semester) !== payload.semester) throw new ApiError(422, 'Subject, program, semester and campus do not match');
    if (req.role === 'HOD' && String(req.faculty?.department || '') !== String(program.department)) throw new ApiError(403, 'Exam is outside your department');
  }
  if (new Date(payload.examDate) < new Date(year.startDate) || new Date(payload.examDate) > new Date(year.endDate)) throw new ApiError(422, 'Exam date must fall inside the selected academic year');
  if (req.role === 'FACULTY') {
    const assigned = await FacultyAssignment.exists(examAssignmentFilter(payload, req.membership?.faculty));
    if (!assigned) throw new ApiError(403, 'You are not assigned to this exam cohort and subject');
  }
  const exam = await EducationExam.create(payload);
  await audit(req, 'CREATE_EDUCATION_EXAM', 'EducationExam', exam._id, `Created exam ${exam.title}`);
  return created(res, { message: 'Exam created', data: exam });
});

const updateExamStatus = asyncHandler(async (req, res) => {
  const exam = await EducationExam.findById(req.params.id);
  if (!exam) throw new ApiError(404, 'Exam not found');
  if (req.role === 'HOD') {
    if (exam.level !== 'COLLEGE' || !req.faculty?.department || String((await Program.findById(exam.program))?.department || '') !== String(req.faculty.department)) throw new ApiError(403, 'Exam is outside your department');
  }
  if (req.body.status === 'PUBLISHED' && exam.status !== 'COMPLETED' && exam.status !== 'PUBLISHED') throw new ApiError(409, 'Complete the exam before publishing results');
  const wasPublished = exam.status === 'PUBLISHED';
  exam.status = req.body.status; await exam.save();
  await audit(req, 'UPDATE_EDUCATION_EXAM_STATUS', 'EducationExam', exam._id, `Changed exam status to ${exam.status}`);
  if (exam.status === 'PUBLISHED' && !wasPublished) {
    const students = await EducationExamResult.distinct('student', { exam: exam._id });
    for (let offset = 0; offset < students.length; offset += 100) {
      await Promise.all(students.slice(offset, offset + 100).map((studentId) => notifyStudentAndGuardians({
        tenantId: req.tenantId, studentId, type: 'EXAM', title: 'Exam results published',
        message: `Results for ${exam.title} are now available in the parent/student portal.`,
        link: '/education/services', dedupeKey: `exam-published:${exam._id}:${studentId}`,
      })));
    }
  }
  return ok(res, { message: 'Exam status updated', data: exam });
});

const upsertExamResult = asyncHandler(async (req, res) => {
  const exam = await EducationExam.findById(req.params.id);
  if (!exam || exam.status !== 'COMPLETED') throw new ApiError(409, 'Exam must be marked completed before entering results');
  if (req.role === 'HOD' && (exam.level !== 'COLLEGE' || String((await Program.findById(exam.program))?.department || '') !== String(req.faculty?.department || ''))) throw new ApiError(403, 'Exam is outside your department');
  if (req.role === 'FACULTY') {
    const assigned = await FacultyAssignment.exists(examAssignmentFilter(exam, req.membership?.faculty));
    if (!assigned) throw new ApiError(403, 'You are not assigned to this exam subject');
  }
  const studentId = oid(req.body.student, 'Student');
  const enrollment = await Enrollment.findOne({ student: studentId, academicYear: exam.academicYear, status: 'ENROLLED', ...examCohortFilter(exam) });
  if (!enrollment) throw new ApiError(422, 'Student is not actively enrolled in this exam cohort');
  const marks = Number(req.body.marksObtained);
  if (marks > exam.totalMarks) throw new ApiError(422, 'Marks obtained cannot exceed total marks');
  const result = await EducationExamResult.findOneAndUpdate({ exam: exam._id, student: studentId }, { $set: { marksObtained: marks, grade: req.body.grade || '', remarks: req.body.remarks || '', enteredBy: req.user._id } }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
  await audit(req, 'UPSERT_EDUCATION_EXAM_RESULT', 'EducationExamResult', result._id, `Saved result for exam ${exam.title}`);
  return ok(res, { message: 'Exam result saved', data: result });
});

const listExamResults = asyncHandler(async (req, res) => {
  const exam = await EducationExam.findById(req.params.id);
  if (!exam) throw new ApiError(404, 'Exam not found');
  if (req.role === 'PARENT' || req.role === 'STUDENT') {
    if (exam.status !== 'PUBLISHED') throw new ApiError(403, 'Results are not published yet');
    const students = req.role === 'PARENT' ? await parentStudentIds(req) : [req.membership?.student].filter(Boolean);
    return ok(res, { message: 'Published results fetched', data: await EducationExamResult.find({ exam: exam._id, student: { $in: students } }).populate('student', 'admissionNo firstName lastName').lean() });
  }
  if (req.role === 'HOD' && (exam.level !== 'COLLEGE' || String((await Program.findById(exam.program))?.department || '') !== String(req.faculty?.department || ''))) throw new ApiError(403, 'Exam is outside your department');
  if (req.role === 'FACULTY') {
    const assigned = await FacultyAssignment.exists(examAssignmentFilter(exam, req.membership?.faculty));
    if (!assigned) throw new ApiError(403, 'You are not assigned to this exam subject');
  }
  const data = await EducationExamResult.find({ exam: exam._id }).sort({ marksObtained: -1 }).populate('student', 'admissionNo firstName lastName').lean();
  return ok(res, { message: 'Exam results fetched', data });
});


const listExamStudents = asyncHandler(async (req, res) => {
  const exam = await EducationExam.findById(req.params.id);
  if (!exam) throw new ApiError(404, 'Exam not found');
  if (req.role === 'HOD' && (exam.level !== 'COLLEGE' || String((await Program.findById(exam.program))?.department || '') !== String(req.faculty?.department || ''))) throw new ApiError(403, 'Exam is outside your department');
  if (req.role === 'FACULTY' && !(await FacultyAssignment.exists(examAssignmentFilter(exam, req.membership?.faculty)))) throw new ApiError(403, 'You are not assigned to this exam subject and cohort');
  const studentIds = await Enrollment.find({ academicYear: exam.academicYear, status: 'ENROLLED', ...examCohortFilter(exam) }).distinct('student');
  const data = await Student.find({ _id: { $in: studentIds }, status: 'ACTIVE' }).select('admissionNo firstName lastName').sort({ lastName: 1, firstName: 1 }).lean();
  return ok(res, { message: 'Exam cohort students fetched', data });
});

const parentPerformance = asyncHandler(async (req, res) => {
  const studentId = oid(req.params.studentId, 'Student');
  await assertParentStudent(req, studentId);
  const [invoices, results, publishedSessions] = await Promise.all([
    EducationFeeInvoice.find({ student: studentId, status: { $ne: 'VOID' } }).select('invoiceNumber totalAmount paidAmount dueDate status').sort({ dueDate: -1 }).lean(),
    EducationExamResult.find({ student: studentId }).populate({ path: 'exam', match: { status: 'PUBLISHED' }, select: 'title examDate totalMarks passingMarks subject', populate: { path: 'subject', select: 'name code' } }).lean(),
    EducationAttendanceSession.find({ status: 'PUBLISHED' }).distinct('_id'),
  ]);
  // Keep the attendance aggregation tenant-scoped and only include published sessions.
  const records = publishedSessions.length ? await EducationAttendanceRecord.find({ student: studentId, session: { $in: publishedSessions } }).lean() : [];
  const eligible = records.filter((r) => !['EXCUSED', 'MEDICAL'].includes(r.status));
  const present = eligible.filter((r) => ['PRESENT', 'LATE', 'ON_DUTY'].includes(r.status)).length;
  const attendancePercentage = eligible.length ? Math.round((present / eligible.length) * 1000) / 10 : null;
  return ok(res, { message: 'Student performance summary fetched', data: { invoices, examResults: results.filter((r) => r.exam), attendance: { totalEligibleSessions: eligible.length, attendedSessions: present, percentage: attendancePercentage } } });
});

module.exports = { linkGuardian, revokeGuardian, parentChildren, listFeeInvoices, createFeeInvoice, recordFeePayment, listFeePayments, listExams, createExam, updateExamStatus, upsertExamResult, listExamResults, listExamStudents, parentPerformance };
