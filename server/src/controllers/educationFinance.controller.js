const crypto = require('crypto');
const mongoose = require('mongoose');
const {
  Student, AcademicYear, Enrollment, EducationTransportAssignment, EducationHostelAllocation,
  EducationFeeInvoice, EducationFeePayment, EducationPaymentOrder, GuardianStudentLink,
  EducationGradeScale, EducationReportCard, EducationExam, EducationExamResult, Subject, FacultyAssignment, Program,
} = require('../models');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { withTenantLock } = require('../services/membershipService');
const { runWithTenant } = require('../utils/tenantScope');
const { notifyStudentAndGuardians } = require('../services/educationNotificationService');
const { logAction } = require('../services/auditService');

const oid = (value, label) => {
  if (!mongoose.Types.ObjectId.isValid(value)) throw new ApiError(422, `${label} is invalid`, null, 'VALIDATION_ERROR');
  return new mongoose.Types.ObjectId(value);
};
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
async function audit(req, action, type, id, description) {
  await logAction({ user: req.user, tenantId: req.tenantId, action, entityType: type, entityId: id, description, ip: req.ip });
}
async function visibleStudentIds(req) {
  if (req.role === 'STUDENT') {
    if (!req.membership?.student) throw new ApiError(403, 'A linked student account is required');
    return [req.membership.student];
  }
  if (req.role === 'PARENT') return GuardianStudentLink.find({ parentUser: req.user._id, status: 'ACTIVE' }).distinct('student');
  return null;
}
async function assertStudentVisible(req, studentId) {
  const ids = await visibleStudentIds(req);
  if (ids && !ids.some((id) => String(id) === String(studentId))) throw new ApiError(403, 'You cannot access this student', null, 'STUDENT_SCOPE');
}


const createRazorpayCheckout = asyncHandler(async (req, res) => {
  if (!env.razorpay.enabled) throw new ApiError(503, 'Online payments are not configured by the institution', null, 'PAYMENTS_NOT_CONFIGURED');
  const invoiceId = oid(req.params.id, 'Invoice');
  const invoice = await EducationFeeInvoice.findById(invoiceId);
  if (!invoice || invoice.status === 'VOID' || invoice.status === 'PAID') throw new ApiError(404, 'Outstanding fee invoice not found');
  await assertStudentVisible(req, invoice.student);

  const data = await withTenantLock(req.tenantId, async () => {
    const currentInvoice = await EducationFeeInvoice.findById(invoiceId);
    if (!currentInvoice || currentInvoice.status === 'VOID' || currentInvoice.status === 'PAID') throw new ApiError(409, 'Invoice is no longer payable');
    const amount = round2(currentInvoice.totalAmount - currentInvoice.paidAmount);
    if (amount <= 0) throw new ApiError(409, 'Invoice has no outstanding balance');
    const amountPaise = Math.round(amount * 100);
    if (amountPaise < 100) throw new ApiError(422, 'Razorpay orders must be at least ₹1.00');

    // Reuse the same outstanding order after a dismissed checkout. This avoids
    // creating parallel payable orders for one invoice.
    const existing = await EducationPaymentOrder.findOne({ invoice: currentInvoice._id, status: 'CREATED' }).sort({ createdAt: -1 });
    if (existing) {
      if (existing.amountPaise !== amountPaise) throw new ApiError(409, 'An earlier online checkout is still pending. Complete that checkout before changing the invoice balance.');
      return { keyId: env.razorpay.keyId, orderId: existing.providerOrderId, amount: existing.amountPaise, currency: existing.currency, invoiceId: currentInvoice._id, invoiceNumber: currentInvoice.invoiceNumber };
    }

    const receipt = `fee_${String(currentInvoice._id).slice(-20)}_${Date.now().toString().slice(-10)}`.slice(0, 40);
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise, currency: 'INR', receipt,
        notes: { tenantId: String(req.tenantId), invoiceId: String(currentInvoice._id), studentId: String(currentInvoice.student) },
      }),
      signal: AbortSignal.timeout(12000),
    }).catch(() => { throw new ApiError(502, 'Unable to create payment order with Razorpay. Please retry.', null, 'PAYMENT_PROVIDER_UNAVAILABLE'); });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.id || Number(payload.amount) !== amountPaise || payload.currency !== 'INR') {
      throw new ApiError(502, payload.error?.description || 'Payment provider rejected the order', null, 'PAYMENT_ORDER_FAILED');
    }
    const order = await EducationPaymentOrder.create({
      invoice: currentInvoice._id, student: currentInvoice.student, provider: 'RAZORPAY',
      providerOrderId: payload.id, amountPaise, currency: 'INR', status: 'CREATED',
    });
    return { keyId: env.razorpay.keyId, orderId: order.providerOrderId, amount: order.amountPaise, currency: order.currency, invoiceId: currentInvoice._id, invoiceNumber: currentInvoice.invoiceNumber };
  });
  return created(res, { message: 'Secure checkout order ready', data });
});

const razorpayWebhook = asyncHandler(async (req, res) => {
  if (!env.razorpay.webhookSecret) throw new ApiError(503, 'Payment webhook is not configured');
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = req.rawBody;
  if (!rawBody || !signature) throw new ApiError(400, 'Missing signed webhook payload');
  const expected = crypto.createHmac('sha256', env.razorpay.webhookSecret).update(rawBody).digest('hex');
  const supplied = Buffer.from(signature, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  if (supplied.length !== expectedBuffer.length || !crypto.timingSafeEqual(supplied, expectedBuffer)) {
    throw new ApiError(401, 'Invalid Razorpay webhook signature', null, 'INVALID_WEBHOOK_SIGNATURE');
  }

  const event = req.body?.event;
  const payment = req.body?.payload?.payment?.entity;
  if (!payment?.order_id) return ok(res, { message: 'Webhook event ignored' });
  // Read only the tenant locator from the native collection, then re-enter
  // tenant context before any Mongoose query or mutation.
  const rawOrder = await EducationPaymentOrder.collection.findOne({ providerOrderId: payment.order_id });
  if (!rawOrder) return ok(res, { message: 'Unknown provider order ignored' });
  await runWithTenant(rawOrder.tenantId, async () => {
    const order = await EducationPaymentOrder.findById(rawOrder._id);
    if (!order) return;
    const eventId = String(req.headers['x-razorpay-event-id'] || '');
    if (eventId && order.webhookEventIds.includes(eventId)) return;
    if (event === 'payment.failed') {
      await withTenantLock(order.tenantId, async () => {
        const current = await EducationPaymentOrder.findById(order._id);
        if (!current || (eventId && current.webhookEventIds.includes(eventId))) return;
        if (current.status === 'CREATED') {
          current.status = 'FAILED';
          current.failureReason = String(payment.error_description || payment.error_reason || 'Payment failed').slice(0, 300);
        }
        if (eventId) current.webhookEventIds.push(eventId);
        await current.save();
      });
      return;
    }
    if (event !== 'payment.captured') return;
    if (Number(payment.amount) !== order.amountPaise || payment.currency !== order.currency || payment.status !== 'captured') {
      throw new ApiError(400, 'Captured payment amount or currency does not match the order');
    }
    let paymentNotification = null;
    await withTenantLock(order.tenantId, async () => {
      const current = await EducationPaymentOrder.findById(order._id);
      if (!current || current.status === 'CAPTURED' || (eventId && current.webhookEventIds.includes(eventId))) return;
      const invoice = await EducationFeeInvoice.findById(current.invoice);
      if (!invoice || invoice.status === 'VOID') throw new ApiError(409, 'Invoice is no longer payable');
      const amount = round2(current.amountPaise / 100);
      const balance = round2(invoice.totalAmount - invoice.paidAmount);
      if (amount > balance + 0.001) throw new ApiError(409, 'Captured amount exceeds current invoice balance');
      const duplicate = await EducationFeePayment.findOne({ method: 'RAZORPAY', reference: payment.id });
      if (!duplicate) {
        await EducationFeePayment.create({
          invoice: invoice._id, student: invoice.student, amount, method: 'RAZORPAY',
          reference: payment.id, receivedAt: payment.created_at ? new Date(payment.created_at * 1000) : new Date(),
          receivedBy: null, notes: 'Verified Razorpay payment capture webhook',
        });
        invoice.paidAmount = round2(invoice.paidAmount + amount);
        invoice.status = invoice.paidAmount >= invoice.totalAmount - 0.001 ? 'PAID' : 'PARTIAL';
        await invoice.save();
        paymentNotification = { studentId: invoice.student, invoiceNumber: invoice.invoiceNumber, amount };
      }
      current.status = 'CAPTURED'; current.providerPaymentId = payment.id; current.capturedAt = new Date();
      if (eventId) current.webhookEventIds.push(eventId);
      await current.save();
    });
    if (paymentNotification) await notifyStudentAndGuardians({
      tenantId: order.tenantId, studentId: paymentNotification.studentId, type: 'FEES',
      title: 'Online fee payment confirmed',
      message: `An online payment of ₹${paymentNotification.amount.toFixed(2)} was confirmed for invoice ${paymentNotification.invoiceNumber}.`,
      link: '/education/finance', dedupeKey: `razorpay-capture:${payment.id}`,
    });
  });
  return ok(res, { message: 'Payment capture reconciled' });
});

const generateFacilityInvoices = asyncHandler(async (req, res) => {
  const academicYear = await AcademicYear.findById(oid(req.body.academicYear, 'Academic year'));
  if (!academicYear) throw new ApiError(404, 'Academic year not found');
  const month = req.body.month;
  const [yearPart, monthPart] = month.split('-').map(Number);
  const start = new Date(Date.UTC(yearPart, monthPart - 1, 1));
  const end = new Date(Date.UTC(yearPart, monthPart, 0, 23, 59, 59, 999));
  if (end < new Date(academicYear.startDate) || start > new Date(academicYear.endDate)) throw new ApiError(422, 'Billing month must overlap the selected academic year');
  const dueDate = new Date(`${req.body.dueDate}T00:00:00.000Z`);
  const [transport, hostel] = await Promise.all([
    EducationTransportAssignment.find({ status: 'ACTIVE', effectiveFrom: { $lte: end }, $or: [{ effectiveUntil: null }, { effectiveUntil: { $gte: start } }] }).populate('route', 'name code'),
    EducationHostelAllocation.find({ status: 'ACTIVE', allocatedFrom: { $lte: end }, $or: [{ allocatedUntil: null }, { allocatedUntil: { $gte: start } }] }).populate('room', 'hostelName roomNumber monthlyFee'),
  ]);
  const byStudent = new Map();
  for (const assignment of transport) {
    const line = { title: `Transport — ${assignment.route?.name || 'Route'} (${month})`, amount: round2(assignment.monthlyFee) };
    if (line.amount <= 0) continue;
    const key = String(assignment.student);
    byStudent.set(key, [...(byStudent.get(key) || []), line]);
  }
  for (const allocation of hostel) {
    const line = { title: `Hostel — ${allocation.room?.hostelName || 'Hostel'} / ${allocation.room?.roomNumber || ''} (${month})`, amount: round2(allocation.room?.monthlyFee || 0) };
    if (line.amount <= 0) continue;
    const key = String(allocation.student);
    byStudent.set(key, [...(byStudent.get(key) || []), line]);
  }
  let createdCount = 0; let skippedCount = 0; const createdInvoices = [];
  for (const [studentId, lines] of byStudent.entries()) {
    const student = await Student.findById(studentId);
    if (!student || student.status !== 'ACTIVE') { skippedCount += 1; continue; }
    const enrollment = await Enrollment.findOne({ student: student._id, academicYear: academicYear._id, campus: student.campus, status: 'ENROLLED' });
    if (!enrollment) { skippedCount += 1; continue; }
    const invoiceNumber = `FAC-${yearPart}${String(monthPart).padStart(2, '0')}-${String(student._id)}`;
    const totalAmount = round2(lines.reduce((sum, line) => sum + line.amount, 0));
    const result = await withTenantLock(req.tenantId, async () => {
      const existing = await EducationFeeInvoice.findOne({ invoiceNumber });
      if (existing) return { created: false, invoice: existing };
      const invoice = await EducationFeeInvoice.create({
        invoiceNumber, student: student._id, academicYear: academicYear._id, campus: student.campus,
        lines, totalAmount, dueDate, createdBy: req.user._id,
        notes: `Automatically generated facility charges for ${month}`,
      });
      return { created: true, invoice };
    });
    if (result.created) { createdCount += 1; createdInvoices.push(result.invoice); } else skippedCount += 1;
  }
  await audit(req, 'GENERATE_EDUCATION_FACILITY_INVOICES', 'EducationFeeInvoice', null, `Generated ${createdCount} facility invoices for ${month}`);
  return created(res, { message: 'Facility fee billing completed', data: { month, createdCount, skippedCount, invoices: createdInvoices } });
});

const listGradeScales = asyncHandler(async (req, res) => {
  const data = await EducationGradeScale.find({ status: 'ACTIVE' }).sort({ isDefault: -1, name: 1 }).lean();
  return ok(res, { message: 'Grade scales fetched', data });
});
const createGradeScale = asyncHandler(async (req, res) => {
  const candidate = new EducationGradeScale({ ...req.body, isDefault: false, createdBy: req.user._id });
  await candidate.validate();
  const scale = await withTenantLock(req.tenantId, async () => {
    if (req.body.isDefault) await EducationGradeScale.updateMany({ isDefault: true }, { $set: { isDefault: false } });
    candidate.isDefault = Boolean(req.body.isDefault);
    await candidate.save();
    return candidate;
  });
  await audit(req, 'CREATE_EDUCATION_GRADE_SCALE', 'EducationGradeScale', scale._id, `Created grade scale ${scale.name}`);
  return created(res, { message: 'Grade scale created', data: scale });
});

function bandFor(scale, percentage) {
  return scale.bands.find((band) => percentage >= band.minPercentage && percentage <= band.maxPercentage);
}
const generateReportCard = asyncHandler(async (req, res) => {
  const studentId = oid(req.body.student, 'Student');
  const yearId = oid(req.body.academicYear, 'Academic year');
  const student = await Student.findById(studentId);
  const year = await AcademicYear.findById(yearId);
  if (!student || !year) throw new ApiError(404, 'Student or academic year not found');
  const activeEnrollment = await Enrollment.findOne({ student: studentId, academicYear: yearId, status: { $in: ['ENROLLED', 'COMPLETED'] } });
  if (!activeEnrollment) throw new ApiError(422, 'Student has no enrollment in the selected academic year');
  if (req.role === 'HOD') {
    // HOD generation is restricted to their own College department.
    const enrollment = await Enrollment.findOne({ student: studentId, academicYear: yearId, status: { $in: ['ENROLLED', 'COMPLETED'] }, level: 'COLLEGE' });
    if (!enrollment || String(enrollment.department || '') !== String(req.faculty?.department || '')) throw new ApiError(403, 'Student is outside your department');
  }
  const scale = req.body.gradeScale
    ? await EducationGradeScale.findById(oid(req.body.gradeScale, 'Grade scale'))
    : await EducationGradeScale.findOne({ isDefault: true, status: 'ACTIVE' });
  if (!scale) throw new ApiError(422, 'Configure an active default grade scale before generating report cards');
  const results = await EducationExamResult.find({ student: studentId })
    .populate({ path: 'exam', match: { academicYear: yearId, status: 'PUBLISHED' }, select: 'title totalMarks subject academicYear' })
    .lean();
  const valid = results.filter((row) => row.exam && row.exam.totalMarks > 0);
  if (!valid.length) throw new ApiError(422, 'No published exam results exist for this student and academic year');
  const grouped = new Map();
  for (const row of valid) {
    const key = String(row.exam.subject);
    const group = grouped.get(key) || { subject: row.exam.subject, totalMarks: 0, marksObtained: 0, examsCount: 0 };
    group.totalMarks += Number(row.exam.totalMarks);
    group.marksObtained += Number(row.marksObtained);
    group.examsCount += 1;
    grouped.set(key, group);
  }
  const subjects = [];
  for (const group of grouped.values()) {
    const percentage = round2((group.marksObtained / group.totalMarks) * 100);
    const band = bandFor(scale, percentage);
    if (!band) throw new ApiError(422, `Grade scale does not cover ${percentage}%`);
    const subject = await Subject.findById(group.subject).select('name');
    subjects.push({
      subject: group.subject, subjectName: subject?.name || 'Subject',
      examsCount: group.examsCount, totalMarks: group.totalMarks, marksObtained: round2(group.marksObtained),
      percentage, grade: band.grade, gradePoint: band.gradePoint,
    });
  }
  const totalMarks = subjects.reduce((sum, row) => sum + row.totalMarks, 0);
  const marksObtained = round2(subjects.reduce((sum, row) => sum + row.marksObtained, 0));
  const percentage = round2((marksObtained / totalMarks) * 100);
  const overallBand = bandFor(scale, percentage);
  const gpa = round2(subjects.reduce((sum, row) => sum + row.gradePoint, 0) / subjects.length);
  const previousCards = await EducationReportCard.find({ student: studentId, status: 'PUBLISHED', academicYear: { $ne: yearId } }).select('gpa').lean();
  const cgpa = round2((previousCards.reduce((sum, row) => sum + Number(row.gpa || 0), 0) + gpa) / (previousCards.length + 1));
  const reportCard = await EducationReportCard.findOneAndUpdate(
    { student: studentId, academicYear: yearId },
    { $set: {
      student: studentId, academicYear: yearId, gradeScale: scale._id, subjects,
      totalMarks, marksObtained, percentage, gpa, cgpa, overallGrade: overallBand?.grade || '',
      examsCount: valid.length, generatedBy: req.user._id, status: 'DRAFT', publishedAt: null,
    } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await audit(req, 'GENERATE_EDUCATION_REPORT_CARD', 'EducationReportCard', reportCard._id, `Generated report card for ${student.admissionNo} / ${year.name}`);
  return created(res, { message: 'Report card generated as draft', data: reportCard });
});

const publishReportCard = asyncHandler(async (req, res) => {
  const report = await EducationReportCard.findById(req.params.id);
  if (!report) throw new ApiError(404, 'Report card not found');
  if (req.role === 'HOD') {
    const enrollment = await Enrollment.findOne({ student: report.student, academicYear: report.academicYear, level: 'COLLEGE', status: 'ENROLLED' });
    if (!enrollment || String(enrollment.department || '') !== String(req.faculty?.department || '')) throw new ApiError(403, 'Report card is outside your department');
  }
  const previousCards = await EducationReportCard.find({ student: report.student, status: 'PUBLISHED', academicYear: { $ne: report.academicYear } }).select('gpa').lean();
  report.cgpa = round2((previousCards.reduce((sum, row) => sum + Number(row.gpa || 0), 0) + Number(report.gpa)) / (previousCards.length + 1));
  report.status = 'PUBLISHED'; report.publishedAt = new Date(); await report.save();
  await audit(req, 'PUBLISH_EDUCATION_REPORT_CARD', 'EducationReportCard', report._id, 'Published student report card');
  return ok(res, { message: 'Report card published', data: report });
});

const listReportCards = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.role === 'STUDENT' || req.role === 'PARENT') {
    const ids = await visibleStudentIds(req);
    filter.student = { $in: ids || [] }; filter.status = 'PUBLISHED';
  } else {
    if (req.query.student) filter.student = oid(req.query.student, 'Student');
    if (req.query.academicYear) filter.academicYear = oid(req.query.academicYear, 'Academic year');
    if (req.role === 'HOD') {
      const enrollments = await Enrollment.find({
        level: 'COLLEGE', status: { $in: ['ENROLLED', 'COMPLETED'] },
        department: req.faculty?.department,
        ...(req.query.academicYear ? { academicYear: oid(req.query.academicYear, 'Academic year') } : {}),
      }).select('student academicYear').lean();
      filter.$or = enrollments.map((row) => ({ student: row.student, academicYear: row.academicYear }));
      if (!filter.$or.length) filter.student = { $in: [] };
    } else if (req.role === 'FACULTY') {
      const assignments = await FacultyAssignment.find({ faculty: req.membership?.faculty, status: 'ACTIVE' }).lean();
      const reportScopes = [];
      for (const assignment of assignments) {
        const cohort = assignment.level === 'SCHOOL'
          ? { level: 'SCHOOL', class: assignment.schoolClass, ...(assignment.section ? { section: assignment.section } : {}) }
          : { level: 'COLLEGE', program: assignment.program, semester: assignment.semester };
        const students = await Enrollment.find({
          ...cohort, academicYear: assignment.academicYear, status: { $in: ['ENROLLED', 'COMPLETED'] },
        }).distinct('student');
        if (students.length) reportScopes.push({ student: { $in: students }, academicYear: assignment.academicYear });
      }
      filter.$or = reportScopes;
      if (!filter.$or.length) filter.student = { $in: [] };
    }
  }
  const data = await EducationReportCard.find(filter).sort({ createdAt: -1 }).limit(500)
    .populate('student', 'admissionNo firstName lastName')
    .populate('academicYear', 'name code')
    .populate('gradeScale', 'name code').lean();
  return ok(res, { message: 'Report cards fetched', data });
});

module.exports = {
  createRazorpayCheckout, razorpayWebhook, generateFacilityInvoices,
  listGradeScales, createGradeScale, generateReportCard, publishReportCard, listReportCards,
};
