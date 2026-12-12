const { z } = require('zod');
const { objectId, dateString, optionalText, pageQuery, searchQuery } = require('./common');

const optionalId = (label) => objectId(label).optional().nullable().or(z.literal(''));
const optionalEmail = z.string().trim().email().max(160).optional().or(z.literal(''));
const optionalPhone = z.string().trim().max(30).optional().or(z.literal(''));
const optionalNumber = (schema) => z.preprocess((value) => value === '' || value === null ? undefined : value, schema.optional());
const statusQuery = z.enum(['ACTIVE', 'INACTIVE', 'GRADUATED', 'TRANSFERRED', 'SUSPENDED', 'ON_LEAVE', 'PLANNED', 'CURRENT', 'COMPLETED', 'ARCHIVED', 'ENROLLED', 'WITHDRAWN']).optional().or(z.literal(''));
const listQuery = z.object({
  ...pageQuery,
  search: searchQuery,
  status: statusQuery,
  campus: optionalId('Campus'),
  academicYear: optionalId('Academic year'),
  program: optionalId('Program'),
  schoolClass: optionalId('School class'),
  semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
}).strict();
const paramsId = z.object({ id: objectId('id') }).strict();
const studentIdParams = z.object({ studentId: objectId('Student') }).strict();
const studentAccountLink = z.object({ userId: objectId('User') }).strict();

const address = z.object({
  line1: optionalText(160), city: optionalText(80), state: optionalText(80),
  country: optionalText(80), postalCode: optionalText(20),
}).strict().optional();

const campusCreate = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(24),
  campusType: z.enum(['MAIN', 'BRANCH']).optional(),
  address,
  email: optionalEmail,
  phone: optionalPhone,
}).strict();
const campusUpdate = campusCreate.partial();

const academicYearCreate = z.object({
  name: z.string().trim().min(4).max(40),
  code: z.string().trim().min(4).max(24),
  startDate: dateString('Start date'),
  endDate: dateString('End date'),
  status: z.enum(['PLANNED', 'CURRENT', 'COMPLETED', 'ARCHIVED']).optional(),
  description: optionalText(300),
}).strict();
const academicYearUpdate = academicYearCreate.partial();

const guardian = z.object({
  name: optionalText(120),
  relationship: z.enum(['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER']).optional(),
  email: optionalEmail,
  phone: optionalPhone,
}).strict().optional();
const studentCreate = z.object({
  admissionNo: z.string().trim().min(1).max(40),
  firstName: z.string().trim().min(1).max(80),
  lastName: optionalText(80),
  email: optionalEmail,
  phone: optionalPhone,
  dateOfBirth: dateString('Date of birth').optional().nullable().or(z.literal('')),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional().or(z.literal('')),
  admissionDate: dateString('Admission date'),
  campus: objectId('Campus'),
  guardian,
  address,
  notes: optionalText(1000),
}).strict();
const studentUpdate = studentCreate.partial();
const statusUpdate = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'GRADUATED', 'TRANSFERRED', 'SUSPENDED']) }).strict();
const facultyStatusUpdate = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'ON_LEAVE']) }).strict();
const enrollmentStatusUpdate = z.object({ status: z.enum(['COMPLETED', 'WITHDRAWN', 'TRANSFERRED']) }).strict();

const facultyCreate = z.object({
  facultyCode: z.string().trim().min(1).max(40),
  firstName: z.string().trim().min(1).max(80),
  lastName: optionalText(80),
  email: optionalEmail,
  phone: optionalPhone,
  campus: objectId('Campus'),
  department: optionalId('Department'),
  employee: optionalId('Employee'),
  designation: optionalText(100),
  joiningDate: dateString('Joining date'),
  notes: optionalText(1000),
}).strict();
const facultyUpdate = facultyCreate.partial();

const classCreate = z.object({
  name: z.string().trim().min(1).max(60),
  code: z.string().trim().min(1).max(24),
  level: optionalNumber(z.coerce.number().int().min(0).max(15)),
  displayOrder: optionalNumber(z.coerce.number().int().min(0).max(1000)),
}).strict();
const classUpdate = classCreate.partial();

const sectionCreate = z.object({
  campus: objectId('Campus'),
  academicYear: objectId('Academic year'),
  schoolClass: objectId('Class'),
  name: z.string().trim().min(1).max(20),
  classTeacher: optionalId('Class teacher'),
  room: optionalText(40),
  capacity: optionalNumber(z.coerce.number().int().min(1).max(500)),
}).strict();
const sectionUpdate = sectionCreate.partial();

const departmentCreate = z.object({
  campus: objectId('Campus'),
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(24),
  description: optionalText(500),
  head: optionalId('Department head'),
}).strict();
const departmentUpdate = departmentCreate.partial();

const programCreate = z.object({
  campus: objectId('Campus'),
  department: objectId('Department'),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(24),
  award: optionalText(80),
  durationSemesters: z.coerce.number().int().min(1).max(20),
}).strict();
const programUpdate = programCreate.partial();

const subjectCreate = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(24),
  subjectType: z.enum(['CORE', 'ELECTIVE', 'OPTIONAL']).optional(),
  schoolClass: optionalId('School class'),
  program: optionalId('Program'),
  semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
  credits: optionalNumber(z.coerce.number().min(0).max(30)),
}).strict();
const subjectUpdate = subjectCreate.partial();

const enrollmentCreate = z.object({
  student: objectId('Student'),
  academicYear: objectId('Academic year'),
  campus: objectId('Campus'),
  class: optionalId('Class'),
  section: optionalId('Section'),
  department: optionalId('Department'),
  program: optionalId('Program'),
  semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
  rollNumber: optionalText(40),
  enrolledOn: dateString('Enrollment date').optional().or(z.literal('')),
  remarks: optionalText(500),
}).strict();


const assignmentCreate = z.object({
  faculty: objectId('Faculty'), academicYear: objectId('Academic year'), campus: objectId('Campus'), subject: objectId('Subject'),
  schoolClass: optionalId('Class'), section: optionalId('Section'), program: optionalId('Program'),
  semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
}).strict();
const assignmentStatus = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) }).strict();
const attendanceSessionCreate = z.object({
  academicYear: objectId('Academic year'), campus: objectId('Campus'), subject: objectId('Subject'), faculty: optionalId('Faculty'),
  schoolClass: optionalId('Class'), section: optionalId('Section'), program: optionalId('Program'), semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
  sessionDate: dateString('Session date'), startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }),
  method: z.enum(['ID_CARD_QR', 'DYNAMIC_QR', 'MANUAL']).optional(), notes: optionalText(500),
}).strict();
const attendanceSessionQuery = z.object({
  status: z.enum(['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED', 'CANCELLED']).optional(),
  academicYear: optionalId('Academic year'), date: dateString('Date').optional(),
}).strict();
const idCardScan = z.object({ sessionId: objectId('Session'), qrPayload: z.string().min(32).max(200) }).strict();
const dynamicQrScan = z.object({ token: z.string().min(30).max(3000) }).strict();
const manualAttendance = z.object({
  studentId: objectId('Student'), status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY']), remarks: optionalText(500),
}).strict();
const attendanceCorrection = z.object({
  status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY']), reason: z.string().trim().min(5).max(500),
}).strict();


const timetableEntryCreate = z.object({
  academicYear: objectId('Academic year'), campus: objectId('Campus'), faculty: objectId('Faculty'), subject: objectId('Subject'),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Start time must use HH:mm'),
  endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'End time must use HH:mm'),
  schoolClass: optionalId('Class'), section: optionalId('Section'), program: optionalId('Program'),
  semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
  room: optionalText(40), effectiveFrom: dateString('Effective-from date').optional(),
  effectiveUntil: dateString('Effective-until date').optional(), notes: optionalText(500),
}).strict();
const timetableEntryStatus = z.object({ status: z.enum(['ACTIVE', 'INACTIVE']) }).strict();
const timetableQuery = z.object({ academicYear: optionalId('Academic year'), dayOfWeek: z.coerce.number().int().min(0).max(6).optional() }).strict();
const correctionRequestCreate = z.object({
  requestedStatus: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY']),
  reason: z.string().trim().min(5).max(500),
}).strict();
const correctionReview = z.object({ decision: z.enum(['APPROVE', 'REJECT']), reviewNote: optionalText(500) }).strict();
const correctionQuery = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() }).strict();
const correctionRecordParams = z.object({ recordId: objectId('Attendance record') }).strict();
const attendanceReportQuery = z.object({
  academicYear: optionalId('Academic year'), minimumPercentage: z.coerce.number().min(1).max(100).optional(),
  includeAll: z.enum(['true', 'false']).optional(),
}).strict();


const guardianLinkParams = z.object({ studentId: objectId('Student') }).strict();
const guardianRevokeParams = z.object({ id: objectId('Guardian link') }).strict();
const feeInvoiceCreate = z.object({
  invoiceNumber: z.string().trim().min(2).max(40), student: objectId('Student'), academicYear: objectId('Academic year'), campus: objectId('Campus'),
  lines: z.array(z.object({ title: z.string().trim().min(2).max(120), amount: z.coerce.number().positive().max(100000000).multipleOf(0.01) }).strict()).min(1).max(30),
  dueDate: dateString('Due date'), notes: optionalText(500),
}).strict();
const feePaymentCreate = z.object({
  amount: z.coerce.number().positive().max(100000000).multipleOf(0.01), method: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'CARD', 'OTHER']),
  reference: optionalText(100), receivedAt: z.string().datetime({ offset: true }).optional(), notes: optionalText(500),
}).strict();
const feeInvoiceQuery = z.object({ student: optionalId('Student'), academicYear: optionalId('Academic year') }).strict();
const feePaymentQuery = z.object({ invoice: optionalId('Invoice') }).strict();
const examCreate = z.object({
  title: z.string().trim().min(2).max(120), examType: z.enum(['UNIT_TEST', 'MIDTERM', 'FINAL', 'PRACTICAL', 'ASSIGNMENT', 'OTHER']).optional(),
  academicYear: objectId('Academic year'), campus: objectId('Campus'), subject: objectId('Subject'), examDate: dateString('Exam date'),
  totalMarks: z.coerce.number().int().min(1).max(10000), passingMarks: z.coerce.number().int().min(0).max(10000),
  schoolClass: optionalId('Class'), section: optionalId('Section'), program: optionalId('Program'), semester: optionalNumber(z.coerce.number().int().min(1).max(20)),
}).strict();
const examStatus = z.object({ status: z.enum(['COMPLETED', 'PUBLISHED', 'CANCELLED']) }).strict();
const examResultParams = z.object({ id: objectId('Exam') }).strict();
const examResultCreate = z.object({ student: objectId('Student'), marksObtained: z.coerce.number().min(0).max(10000), grade: optionalText(10), remarks: optionalText(500) }).strict();
const parentStudentParams = z.object({ studentId: objectId('Student') }).strict();


const transportRouteCreate = z.object({name:z.string().trim().min(2).max(100),code:z.string().trim().min(2).max(30),campus:objectId('Campus'),vehicleNumber:optionalText(30),driverName:optionalText(100),driverPhone:optionalText(30),capacity:z.coerce.number().int().min(1).max(300),stops:z.array(z.object({name:z.string().trim().min(2).max(100),pickupTime:optionalText(10),dropTime:optionalText(10),monthlyFee:z.coerce.number().min(0).max(1000000)}).strict()).min(1).max(80),notes:optionalText(500)}).strict();
const transportAssign = z.object({student:objectId('Student'),route:objectId('Route'),stopName:z.string().trim().min(2).max(100),monthlyFee:z.coerce.number().min(0).max(1000000).optional(),effectiveFrom:dateString('Effective from')}).strict();
const libraryBookCreate = z.object({isbn:optionalText(30),accessionNo:z.string().trim().min(1).max(40),title:z.string().trim().min(2).max(180),author:optionalText(120),publisher:optionalText(120),category:optionalText(80),campus:objectId('Campus'),totalCopies:z.coerce.number().int().min(1).max(10000)}).strict();
const libraryBookQuery = z.object({campus:optionalId('Campus'),search:z.string().trim().max(80).optional()}).strict();
const libraryIssue = z.object({book:objectId('Book'),student:objectId('Student'),dueAt:z.string().datetime({offset:true}),notes:optionalText(500)}).strict();
const libraryLoanQuery = z.object({student:optionalId('Student'),status:z.enum(['ISSUED','RETURNED','LOST']).optional()}).strict();
const hostelRoomCreate = z.object({campus:objectId('Campus'),hostelName:z.string().trim().min(2).max(100),roomNumber:z.string().trim().min(1).max(30),roomType:z.enum(['SINGLE','DOUBLE','TRIPLE','DORMITORY']),capacity:z.coerce.number().int().min(1).max(100),monthlyFee:z.coerce.number().min(0).max(1000000),status:z.enum(['ACTIVE','MAINTENANCE','INACTIVE']).optional()}).strict();
const hostelRoomQuery = z.object({campus:optionalId('Campus'),status:z.enum(['ACTIVE','MAINTENANCE','INACTIVE']).optional()}).strict();
const hostelAllocate = z.object({room:objectId('Room'),student:objectId('Student'),allocatedFrom:dateString('Allocated from')}).strict();
const hostelAllocationQuery = z.object({student:optionalId('Student'),status:z.enum(['ACTIVE','ENDED']).optional()}).strict();


const facilityInvoiceGenerate = z.object({
  academicYear: objectId('Academic year'),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must use YYYY-MM format'),
  dueDate: dateString('Due date'),
}).strict();
const gradeScaleCreate = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(24),
  isDefault: z.boolean().optional(),
  bands: z.array(z.object({
    grade: z.string().trim().min(1).max(10),
    minPercentage: z.coerce.number().min(0).max(100),
    maxPercentage: z.coerce.number().min(0).max(100),
    gradePoint: z.coerce.number().min(0).max(10),
  }).strict()).min(1).max(20),
}).strict();
const reportCardGenerate = z.object({
  student: objectId('Student'),
  academicYear: objectId('Academic year'),
  gradeScale: optionalId('Grade scale'),
}).strict();
const reportCardQuery = z.object({
  student: optionalId('Student'),
  academicYear: optionalId('Academic year'),
}).strict();


const educationAnalyticsQuery = z.object({ academicYear: optionalId('Academic year') }).strict();

module.exports = {
  listQuery, paramsId, campusCreate, campusUpdate, academicYearCreate, academicYearUpdate,
  studentCreate, studentUpdate, statusUpdate, facultyCreate, facultyUpdate, facultyStatusUpdate, enrollmentStatusUpdate,
  classCreate, classUpdate, sectionCreate, sectionUpdate,
  departmentCreate, departmentUpdate, programCreate, programUpdate,
  subjectCreate, subjectUpdate, enrollmentCreate,
  assignmentCreate, assignmentStatus, attendanceSessionCreate, attendanceSessionQuery, idCardScan, dynamicQrScan, manualAttendance, attendanceCorrection, studentIdParams, studentAccountLink,
  timetableEntryCreate, timetableEntryStatus, timetableQuery, correctionRequestCreate, correctionReview, correctionQuery, correctionRecordParams, attendanceReportQuery,
  guardianLinkParams, guardianRevokeParams, feeInvoiceCreate, feePaymentCreate, feeInvoiceQuery, feePaymentQuery, examCreate, examStatus, examResultParams, examResultCreate, parentStudentParams,
  transportRouteCreate, transportAssign, libraryBookCreate, libraryBookQuery, libraryIssue, libraryLoanQuery, hostelRoomCreate, hostelRoomQuery, hostelAllocate, hostelAllocationQuery,
  facilityInvoiceGenerate, gradeScaleCreate, reportCardGenerate, reportCardQuery, educationAnalyticsQuery,
};
