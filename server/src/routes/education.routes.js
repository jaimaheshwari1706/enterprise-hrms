const router = require('express').Router();
const authenticate = require('../middleware/auth');
const requireRole = require('../middleware/rbac');
const { requireFeature } = require('../middleware/productEntitlement');
const requireEducationTenant = require('../middleware/educationTenant');
const validate = require('../middleware/validate');
const controller = require('../controllers/education.controller');
const operationsController = require('../controllers/educationOperations.controller');
const v = require('../validations/education.validation');

const EDUCATION_ADMINS = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const ACADEMIC_ADMINS = [...EDUCATION_ADMINS, 'HOD'];
const READ_ROLES = [...ACADEMIC_ADMINS, 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR'];
const OVERVIEW_ROLES = [...READ_ROLES, 'STUDENT', 'PARENT'];

router.use(authenticate, ...requireFeature('EDUCATION', 'ACADEMIC_MANAGEMENT'), requireEducationTenant());

router.get('/overview', requireRole(...OVERVIEW_ROLES), controller.getOverview);

// Weekly academic timetable, independent of HR employee shifts.
const TIMETABLE_READ_ROLES = [...READ_ROLES, 'STUDENT'];
router.get('/timetable', requireRole(...TIMETABLE_READ_ROLES), validate.query(v.timetableQuery), operationsController.listTimetable);
router.post('/timetable', requireRole(...ACADEMIC_ADMINS), validate(v.timetableEntryCreate), operationsController.createTimetableEntry);
router.patch('/timetable/:id/status', requireRole(...ACADEMIC_ADMINS), validate.params(v.paramsId), validate(v.timetableEntryStatus), operationsController.updateTimetableStatus);

router.get('/campuses', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listCampuses);
router.post('/campuses', requireRole(...EDUCATION_ADMINS), validate(v.campusCreate), controller.createCampus);
router.patch('/campuses/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.campusUpdate), controller.updateCampus);

router.get('/academic-years', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listAcademicYears);
router.post('/academic-years', requireRole(...EDUCATION_ADMINS), validate(v.academicYearCreate), controller.createAcademicYear);
router.patch('/academic-years/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.academicYearUpdate), controller.updateAcademicYear);
router.post('/academic-years/:id/set-current', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), controller.setCurrentAcademicYear);

router.get('/students', requireRole(...EDUCATION_ADMINS), validate.query(v.listQuery), controller.listStudents);
router.get('/students/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), controller.getStudent);
router.post('/students', requireRole(...EDUCATION_ADMINS), validate(v.studentCreate), controller.createStudent);
router.patch('/students/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.studentUpdate), controller.updateStudent);
router.patch('/students/:id/status', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.statusUpdate), controller.updateStudentStatus);

router.get('/faculty', requireRole(...ACADEMIC_ADMINS), validate.query(v.listQuery), controller.listFaculty);
router.post('/faculty', requireRole(...EDUCATION_ADMINS), validate(v.facultyCreate), controller.createFaculty);
router.patch('/faculty/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.facultyUpdate), controller.updateFaculty);
router.patch('/faculty/:id/status', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.facultyStatusUpdate), controller.updateFacultyStatus);

router.use('/school', requireEducationTenant('SCHOOL'));
router.get('/school/classes', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listClasses);
router.post('/school/classes', requireRole(...EDUCATION_ADMINS), validate(v.classCreate), controller.createClass);
router.patch('/school/classes/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.classUpdate), controller.updateClass);
router.get('/school/sections', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listSections);
router.post('/school/sections', requireRole(...EDUCATION_ADMINS), validate(v.sectionCreate), controller.createSection);
router.patch('/school/sections/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.sectionUpdate), controller.updateSection);
router.get('/school/subjects', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listSubjects);
router.post('/school/subjects', requireRole(...EDUCATION_ADMINS), validate(v.subjectCreate), controller.createSubject);
router.patch('/school/subjects/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.subjectUpdate), controller.updateSubject);

router.use('/college', requireEducationTenant('COLLEGE'));
router.get('/college/departments', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listEducationDepartments);
router.post('/college/departments', requireRole(...EDUCATION_ADMINS), validate(v.departmentCreate), controller.createEducationDepartment);
router.patch('/college/departments/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.departmentUpdate), controller.updateEducationDepartment);
router.get('/college/programs', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listPrograms);
router.post('/college/programs', requireRole(...EDUCATION_ADMINS), validate(v.programCreate), controller.createProgram);
router.patch('/college/programs/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.programUpdate), controller.updateProgram);
router.get('/college/subjects', requireRole(...READ_ROLES), validate.query(v.listQuery), controller.listSubjects);
router.post('/college/subjects', requireRole(...ACADEMIC_ADMINS), validate(v.subjectCreate), controller.createSubject);
router.patch('/college/subjects/:id', requireRole(...ACADEMIC_ADMINS), validate.params(v.paramsId), validate(v.subjectUpdate), controller.updateSubject);

router.get('/enrollments', requireRole(...EDUCATION_ADMINS), validate.query(v.listQuery), controller.listEnrollments);
router.post('/enrollments', requireRole(...EDUCATION_ADMINS), validate(v.enrollmentCreate), controller.createEnrollment);
router.patch('/enrollments/:id/status', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), validate(v.enrollmentStatusUpdate), controller.updateEnrollmentStatus);


// Attendance engine -------------------------------------------------------
const attendanceController = require('../controllers/educationAttendance.controller');
const { qrScanLimiter } = require('../middleware/rateLimiter');
const ATTENDANCE_ADMINS = [...EDUCATION_ADMINS, 'HOD'];
const ATTENDANCE_STAFF = [...ATTENDANCE_ADMINS, 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR'];
router.use('/attendance', ...requireFeature('EDUCATION', 'ATTENDANCE'));
router.get('/attendance/assignments', requireRole(...ATTENDANCE_STAFF), attendanceController.listAssignments);
router.post('/attendance/assignments', requireRole(...ATTENDANCE_ADMINS), validate(v.assignmentCreate), attendanceController.createAssignment);
router.patch('/attendance/assignments/:id/status', requireRole(...ATTENDANCE_ADMINS), validate.params(v.paramsId), validate(v.assignmentStatus), attendanceController.updateAssignmentStatus);
router.get('/attendance/sessions', requireRole(...ATTENDANCE_STAFF), validate.query(v.attendanceSessionQuery), attendanceController.listSessions);
router.post('/attendance/sessions', requireRole(...ATTENDANCE_STAFF), validate(v.attendanceSessionCreate), attendanceController.createSession);
router.post('/attendance/sessions/:id/open', requireRole(...ATTENDANCE_STAFF), validate.params(v.paramsId), attendanceController.openSession);
router.post('/attendance/sessions/:id/close', requireRole(...ATTENDANCE_STAFF), validate.params(v.paramsId), attendanceController.closeSession);
router.post('/attendance/sessions/:id/publish', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), attendanceController.publishSession);
router.get('/attendance/sessions/:id/records', requireRole(...ATTENDANCE_STAFF), validate.params(v.paramsId), attendanceController.listSessionRecords);
router.post('/attendance/sessions/:id/manual', requireRole(...ATTENDANCE_STAFF), validate.params(v.paramsId), validate(v.manualAttendance), attendanceController.markManual);
router.post('/attendance/sessions/:id/dynamic-qr', requireRole(...ATTENDANCE_STAFF), validate.params(v.paramsId), attendanceController.rotateDynamicQr);
router.post('/attendance/scan/id-card', qrScanLimiter, requireRole(...ATTENDANCE_STAFF), validate(v.idCardScan), attendanceController.scanIdCard);
router.post('/attendance/scan/dynamic', qrScanLimiter, requireRole('STUDENT'), validate(v.dynamicQrScan), attendanceController.scanDynamicQr);
router.get('/attendance/me/history', requireRole('STUDENT'), attendanceController.studentHistory);
const ATTENDANCE_USER_ROLES = [...ATTENDANCE_STAFF, 'STUDENT'];
router.get('/attendance/reports', requireRole(...ATTENDANCE_USER_ROLES), validate.query(v.attendanceReportQuery), operationsController.attendanceReport);
router.get('/attendance/correction-requests', requireRole(...ATTENDANCE_USER_ROLES), validate.query(v.correctionQuery), operationsController.listCorrectionRequests);
router.post('/attendance/records/:recordId/correction-requests', requireRole(...ATTENDANCE_USER_ROLES), validate.params(v.correctionRecordParams), validate(v.correctionRequestCreate), operationsController.createCorrectionRequest);
router.patch('/attendance/correction-requests/:id/review', requireRole(...ATTENDANCE_ADMINS), validate.params(v.paramsId), validate(v.correctionReview), operationsController.reviewCorrectionRequest);
router.post('/students/:studentId/link-account', requireRole(...EDUCATION_ADMINS), validate.params(v.studentIdParams), validate(v.studentAccountLink), attendanceController.linkStudentAccount);
router.post('/students/:studentId/qr-credential', ...requireFeature('EDUCATION', 'ATTENDANCE'), requireRole(...EDUCATION_ADMINS), validate.params(v.studentIdParams), attendanceController.issueStudentQr);
router.delete('/students/:studentId/qr-credential', ...requireFeature('EDUCATION', 'ATTENDANCE'), requireRole(...EDUCATION_ADMINS), validate.params(v.studentIdParams), attendanceController.revokeStudentQr);


// Phase 6: parent portal, fee ledger and examinations ---------------------
const servicesController = require('../controllers/educationServices.controller');
const FEE_ADMIN_ROLES = EDUCATION_ADMINS;
const PARENT_READ_ROLES = ['PARENT', 'STUDENT'];
const EXAM_READ_ROLES = [...ACADEMIC_ADMINS, 'FACULTY', 'STUDENT', 'PARENT'];
const EXAM_MANAGERS = [...ACADEMIC_ADMINS, 'FACULTY'];
router.post('/students/:studentId/guardian-link', requireRole(...EDUCATION_ADMINS), validate.params(v.guardianLinkParams), servicesController.linkGuardian);
router.delete('/guardian-links/:id', requireRole(...EDUCATION_ADMINS), validate.params(v.guardianRevokeParams), servicesController.revokeGuardian);
router.get('/parent/children', requireRole('PARENT'), servicesController.parentChildren);
router.get('/parent/children/:studentId/performance', ...requireFeature('EDUCATION', 'ATTENDANCE'), requireRole('PARENT'), validate.params(v.parentStudentParams), servicesController.parentPerformance);

router.get('/fees/invoices', requireRole(...PARENT_READ_ROLES, ...EDUCATION_ADMINS), validate.query(v.feeInvoiceQuery), servicesController.listFeeInvoices);
router.post('/fees/invoices', requireRole(...FEE_ADMIN_ROLES), validate(v.feeInvoiceCreate), servicesController.createFeeInvoice);
router.get('/fees/payments', requireRole(...PARENT_READ_ROLES, ...EDUCATION_ADMINS), validate.query(v.feePaymentQuery), servicesController.listFeePayments);
router.post('/fees/invoices/:id/payments', requireRole(...FEE_ADMIN_ROLES), validate.params(v.paramsId), validate(v.feePaymentCreate), servicesController.recordFeePayment);

router.get('/exams', requireRole(...EXAM_READ_ROLES), servicesController.listExams);
router.post('/exams', requireRole(...EXAM_MANAGERS), validate(v.examCreate), servicesController.createExam);
router.patch('/exams/:id/status', requireRole(...ACADEMIC_ADMINS), validate.params(v.paramsId), validate(v.examStatus), servicesController.updateExamStatus);
router.get('/exams/:id/results', requireRole(...EXAM_READ_ROLES), validate.params(v.paramsId), servicesController.listExamResults);
router.get('/exams/:id/students', requireRole(...EXAM_MANAGERS), validate.params(v.paramsId), servicesController.listExamStudents);
router.put('/exams/:id/results', requireRole(...EXAM_MANAGERS), validate.params(v.examResultParams), validate(v.examResultCreate), servicesController.upsertExamResult);


// Phase 7: transport, library and hostel operations -----------------------
const facilitiesController = require('../controllers/educationFacilities.controller');
const FACILITY_READ_ROLES = [...EDUCATION_ADMINS, 'STUDENT', 'PARENT'];
router.get('/facilities/transport/routes', requireRole(...ACADEMIC_ADMINS), facilitiesController.listTransportRoutes);
router.post('/facilities/transport/routes', requireRole(...EDUCATION_ADMINS), validate(v.transportRouteCreate), facilitiesController.createTransportRoute);
router.get('/facilities/transport/assignments', requireRole(...FACILITY_READ_ROLES), facilitiesController.listTransportAssignments);
router.post('/facilities/transport/assignments', requireRole(...EDUCATION_ADMINS), validate(v.transportAssign), facilitiesController.assignTransport);
router.patch('/facilities/transport/assignments/:id/end', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), facilitiesController.endTransportAssignment);
router.get('/facilities/library/books', requireRole(...FACILITY_READ_ROLES), validate.query(v.libraryBookQuery), facilitiesController.listBooks);
router.post('/facilities/library/books', requireRole(...EDUCATION_ADMINS), validate(v.libraryBookCreate), facilitiesController.createBook);
router.get('/facilities/library/loans', requireRole(...FACILITY_READ_ROLES), validate.query(v.libraryLoanQuery), facilitiesController.listLoans);
router.post('/facilities/library/loans', requireRole(...EDUCATION_ADMINS), validate(v.libraryIssue), facilitiesController.issueBook);
router.patch('/facilities/library/loans/:id/return', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), facilitiesController.returnBook);
router.get('/facilities/hostel/rooms', requireRole(...FACILITY_READ_ROLES), validate.query(v.hostelRoomQuery), facilitiesController.listHostelRooms);
router.post('/facilities/hostel/rooms', requireRole(...EDUCATION_ADMINS), validate(v.hostelRoomCreate), facilitiesController.createHostelRoom);
router.get('/facilities/hostel/allocations', requireRole(...FACILITY_READ_ROLES), validate.query(v.hostelAllocationQuery), facilitiesController.listHostelAllocations);
router.post('/facilities/hostel/allocations', requireRole(...EDUCATION_ADMINS), validate(v.hostelAllocate), facilitiesController.allocateHostel);
router.patch('/facilities/hostel/allocations/:id/end', requireRole(...EDUCATION_ADMINS), validate.params(v.paramsId), facilitiesController.endHostelAllocation);



// Phase 8: online fee payments, facility billing and academic report cards.
const financeController = require('../controllers/educationFinance.controller');
router.post('/fees/invoices/:id/checkout', requireRole('PARENT', 'STUDENT'), validate.params(v.paramsId), financeController.createRazorpayCheckout);
router.post('/fees/generate-facility-invoices', requireRole(...EDUCATION_ADMINS), validate(v.facilityInvoiceGenerate), financeController.generateFacilityInvoices);
router.get('/reports/grade-scales', requireRole(...ACADEMIC_ADMINS), financeController.listGradeScales);
router.post('/reports/grade-scales', requireRole(...EDUCATION_ADMINS), validate(v.gradeScaleCreate), financeController.createGradeScale);
router.post('/reports/generate', requireRole(...ACADEMIC_ADMINS), validate(v.reportCardGenerate), financeController.generateReportCard);
router.patch('/reports/cards/:id/publish', requireRole(...ACADEMIC_ADMINS), validate.params(v.paramsId), financeController.publishReportCard);
router.get('/reports/cards', requireRole(...ACADEMIC_ADMINS, 'STUDENT', 'PARENT'), validate.query(v.reportCardQuery), financeController.listReportCards);


// Phase 9: institution-level education analytics.
const analyticsController = require('../controllers/educationAnalytics.controller');
router.get('/analytics', requireRole(...EDUCATION_ADMINS), validate.query(v.educationAnalyticsQuery), analyticsController.getEducationAnalytics);

module.exports = router;
