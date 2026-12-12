const {
  Campus, AcademicYear, Student, Faculty, SchoolClass, Section,
  EducationDepartment, Program, Subject, Enrollment, Employee,
} = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { getPagination, buildPaginationMeta, getSort } = require('../utils/pagination');
const { containsRegex } = require('../utils/regex');
const { logAction } = require('../services/auditService');
const { withTenantLock } = require('../services/membershipService');

const DATE_FIELDS = ['dateOfBirth', 'admissionDate', 'joiningDate', 'startDate', 'endDate', 'enrolledOn'];
const STUDENT_DATA_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];

function toDate(value) {
  if (!value) return value;
  if (value instanceof Date) return value;
  return new Date(`${value}T00:00:00.000Z`);
}

function cleanOptionalIds(body) {
  const result = { ...body };
  for (const key of ['department', 'employee', 'classTeacher', 'head', 'schoolClass', 'program', 'class', 'section']) {
    if (result[key] === '') result[key] = null;
  }
  for (const key of ['gender', 'subjectType']) {
    if (result[key] === '') delete result[key];
  }
  return result;
}

function castDates(body) {
  const result = cleanOptionalIds(body);
  for (const key of DATE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(result, key)) continue;
    if (result[key] === '') result[key] = null;
    else if (result[key]) result[key] = toDate(result[key]);
  }
  return result;
}

async function assertExists(Model, id, label, { allowInactive = false, allowedStatuses = null } = {}) {
  if (!id) return null;
  const filter = { _id: id };
  if (allowedStatuses?.length) filter.status = { $in: allowedStatuses };
  else if (!allowInactive && Model.schema.path('status')) filter.status = 'ACTIVE';
  const document = await Model.findOne(filter).select('_id status campus academicYear schoolClass department durationSemesters').lean();
  if (!document) throw new ApiError(422, `${label} was not found or is inactive in this organization`, null, 'EDUCATION_REFERENCE_INVALID');
  return document;
}

async function assertCampusLimit(req) {
  const limit = req.productEntitlements?.EDUCATION?.limits?.campuses;
  if (limit == null) return;
  const count = await Campus.countDocuments({});
  if (count >= limit) throw new ApiError(409, `Your Education plan allows ${limit} campus(es). Upgrade the plan to add another campus.`, null, 'EDUCATION_LIMIT_REACHED');
}

async function assertStudentLimit(req) {
  const limit = req.productEntitlements?.EDUCATION?.limits?.students;
  if (limit == null) return;
  const count = await Student.countDocuments({});
  if (count >= limit) throw new ApiError(409, `Your Education plan allows ${limit} student(s). Upgrade the plan to add another student.`, null, 'EDUCATION_LIMIT_REACHED');
}

async function assertStaffLimit(req) {
  const limit = req.productEntitlements?.EDUCATION?.limits?.staff;
  if (limit == null) return;
  const count = await Faculty.countDocuments({});
  if (count >= limit) throw new ApiError(409, `Your Education plan allows ${limit} faculty/staff member(s). Upgrade the plan to add another member.`, null, 'EDUCATION_LIMIT_REACHED');
}

async function audit(req, action, entityType, entityId, description) {
  await logAction({ user: req.user, tenantId: req.tenantId, action, entityType, entityId, description, ip: req.ip });
}

async function paginated(Model, req, filter, sortFields, defaultSort, populate = []) {
  const { page, limit, skip } = getPagination(req.query);
  let query = Model.find(filter).sort(getSort(req.query, sortFields, defaultSort)).skip(skip).limit(limit);
  for (const item of populate) query = query.populate(item);
  const [data, total] = await Promise.all([query, Model.countDocuments(filter)]);
  return { data, pagination: buildPaginationMeta(page, limit, total) };
}

const getOverview = asyncHandler(async (req, res) => {
  const includeStudentNames = STUDENT_DATA_ROLES.includes(req.role);
  const [campuses, activeStudents, totalStudents, activeFaculty, currentYear, recentStudents] = await Promise.all([
    Campus.countDocuments({ status: 'ACTIVE' }),
    Student.countDocuments({ status: 'ACTIVE' }),
    Student.countDocuments({}),
    Faculty.countDocuments({ status: 'ACTIVE' }),
    AcademicYear.findOne({ status: 'CURRENT' }).lean(),
    includeStudentNames
      ? Student.find({}).select('admissionNo firstName lastName admissionDate status campus createdAt').sort({ createdAt: -1 }).limit(5).populate({ path: 'campus', select: 'name code' }).lean()
      : Promise.resolve([]),
  ]);
  return ok(res, {
    message: 'Education overview fetched',
    data: {
      institution: { name: req.tenant.name, type: req.tenant.type },
      totals: { campuses, activeStudents, totalStudents, activeFaculty },
      currentAcademicYear: currentYear,
      recentStudents,
    },
  });
});

// Campuses -----------------------------------------------------------------
const listCampuses = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.$or = [{ name: regex }, { code: regex }, { 'address.city': regex }]; }
  const result = await paginated(Campus, req, filter, ['name', 'code', 'createdAt', 'status'], { name: 1 });
  return ok(res, { message: 'Campuses fetched', ...result });
});

const createCampus = asyncHandler(async (req, res) => {
  const campus = await withTenantLock(req.tenantId, async () => {
    await assertCampusLimit(req);
    return Campus.create(castDates(req.body));
  });
  await audit(req, 'CREATE_CAMPUS', 'Campus', campus._id, `Created campus ${campus.name}`);
  return created(res, { message: 'Campus created', data: campus });
});

const updateCampus = asyncHandler(async (req, res) => {
  const campus = await Campus.findById(req.params.id);
  if (!campus) throw new ApiError(404, 'Campus not found');
  Object.assign(campus, castDates(req.body));
  await campus.save();
  await audit(req, 'UPDATE_CAMPUS', 'Campus', campus._id, `Updated campus ${campus.name}`);
  return ok(res, { message: 'Campus updated', data: campus });
});

// Academic years ----------------------------------------------------------
const listAcademicYears = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.$or = [{ name: regex }, { code: regex }]; }
  const result = await paginated(AcademicYear, req, filter, ['name', 'code', 'startDate', 'endDate', 'status'], { startDate: -1 });
  return ok(res, { message: 'Academic years fetched', ...result });
});

const createAcademicYear = asyncHandler(async (req, res) => {
  let year;
  try {
    year = await AcademicYear.create(castDates(req.body));
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'An academic year with this code already exists or another year is already current.', null, 'ACADEMIC_YEAR_DUPLICATE');
    throw err;
  }
  await audit(req, 'CREATE_ACADEMIC_YEAR', 'AcademicYear', year._id, `Created academic year ${year.name}`);
  return created(res, { message: 'Academic year created', data: year });
});

const updateAcademicYear = asyncHandler(async (req, res) => {
  const year = await AcademicYear.findById(req.params.id);
  if (!year) throw new ApiError(404, 'Academic year not found');
  Object.assign(year, castDates(req.body));
  try { await year.save(); } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'Another academic year is already marked as current', null, 'CURRENT_ACADEMIC_YEAR_EXISTS');
    throw err;
  }
  await audit(req, 'UPDATE_ACADEMIC_YEAR', 'AcademicYear', year._id, `Updated academic year ${year.name}`);
  return ok(res, { message: 'Academic year updated', data: year });
});

const setCurrentAcademicYear = asyncHandler(async (req, res) => withTenantLock(req.tenantId, async () => {
  const year = await AcademicYear.findById(req.params.id);
  if (!year) throw new ApiError(404, 'Academic year not found');
  if (['COMPLETED', 'ARCHIVED'].includes(year.status)) throw new ApiError(409, 'A completed or archived academic year cannot be made current. Update its status first.', null, 'ACADEMIC_YEAR_NOT_REOPENABLE');
  // Serialize tenant-wide current-year changes. The unique partial index is
  // retained as a second guard if an external writer bypasses this service.
  await AcademicYear.updateMany({ status: 'CURRENT', _id: { $ne: year._id } }, { $set: { status: 'COMPLETED' } });
  year.status = 'CURRENT';
  try { await year.save(); } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'Another request changed the current academic year. Refresh and retry.', null, 'CURRENT_ACADEMIC_YEAR_CONFLICT');
    throw err;
  }
  await audit(req, 'SET_CURRENT_ACADEMIC_YEAR', 'AcademicYear', year._id, `Set ${year.name} as current academic year`);
  return ok(res, { message: 'Current academic year updated', data: year });
}));

// Students ----------------------------------------------------------------
const listStudents = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.campus) filter.campus = req.query.campus;
  if (req.query.search) {
    const regex = containsRegex(req.query.search);
    filter.$or = [{ admissionNo: regex }, { firstName: regex }, { lastName: regex }, { email: regex }, { phone: regex }];
  }
  const result = await paginated(Student, req, filter, ['admissionNo', 'firstName', 'lastName', 'admissionDate', 'status', 'createdAt'], { createdAt: -1 }, [{ path: 'campus', select: 'name code' }]);
  return ok(res, { message: 'Students fetched', ...result });
});

const getStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id).populate({ path: 'campus', select: 'name code' });
  if (!student) throw new ApiError(404, 'Student not found');
  return ok(res, { message: 'Student fetched', data: student });
});

const createStudent = asyncHandler(async (req, res) => {
  await assertExists(Campus, req.body.campus, 'Campus');
  const student = await withTenantLock(req.tenantId, async () => {
    await assertStudentLimit(req);
    return Student.create(castDates(req.body));
  });
  await audit(req, 'CREATE_STUDENT', 'Student', student._id, `Admitted student ${student.admissionNo}`);
  return created(res, { message: 'Student created', data: student });
});

const updateStudent = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) throw new ApiError(404, 'Student not found');
  if (req.body.campus) {
    await assertExists(Campus, req.body.campus, 'Campus');
    if (String(req.body.campus) !== String(student.campus)) {
      const activeEnrollment = await Enrollment.exists({ student: student._id, status: 'ENROLLED' });
      if (activeEnrollment) throw new ApiError(409, 'This student has an active enrollment. Use the student transfer workflow before changing campus.', null, 'STUDENT_TRANSFER_REQUIRED');
    }
  }
  Object.assign(student, castDates(req.body));
  await student.save();
  await audit(req, 'UPDATE_STUDENT', 'Student', student._id, `Updated student ${student.admissionNo}`);
  return ok(res, { message: 'Student updated', data: student });
});

const updateStudentStatus = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  if (!student) throw new ApiError(404, 'Student not found');
  if (req.body.status !== 'ACTIVE' && student.status === 'ACTIVE') {
    const activeEnrollment = await Enrollment.exists({ student: student._id, status: 'ENROLLED' });
    if (activeEnrollment) throw new ApiError(409, 'Close or transfer this student’s active enrollment before changing the student status.', null, 'STUDENT_ENROLLMENTS_MUST_BE_CLOSED');
  }
  student.status = req.body.status;
  await student.save();
  await audit(req, 'UPDATE_STUDENT_STATUS', 'Student', student._id, `Changed student ${student.admissionNo} status to ${student.status}`);
  return ok(res, { message: 'Student status updated', data: student });
});

// Faculty -----------------------------------------------------------------
const listFaculty = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.campus) filter.campus = req.query.campus;
  if (req.role === 'HOD') {
    if (req.tenant.type !== 'COLLEGE' || !req.faculty?.department) throw new ApiError(403, 'HOD faculty access requires a linked college department');
    filter.department = req.faculty.department;
  }
  if (req.query.search) {
    const regex = containsRegex(req.query.search);
    filter.$or = [{ facultyCode: regex }, { firstName: regex }, { lastName: regex }, { email: regex }];
  }
  const result = await paginated(Faculty, req, filter, ['facultyCode', 'firstName', 'lastName', 'joiningDate', 'status', 'createdAt'], { createdAt: -1 }, [
    { path: 'campus', select: 'name code' }, { path: 'department', select: 'name code' },
  ]);
  return ok(res, { message: 'Faculty fetched', ...result });
});

const createFaculty = asyncHandler(async (req, res) => {
  await assertExists(Campus, req.body.campus, 'Campus');
  if (req.tenant.type === 'COLLEGE' && !req.body.department) throw new ApiError(422, 'College faculty must be assigned to an academic department');
  if (req.body.department) {
    const department = await assertExists(EducationDepartment, req.body.department, 'Department');
    if (String(department.campus) !== String(req.body.campus)) throw new ApiError(422, 'Faculty and department must belong to the same campus');
  }
  if (req.body.employee) await assertExists(Employee, req.body.employee, 'HRMS employee');
  const faculty = await withTenantLock(req.tenantId, async () => {
    await assertStaffLimit(req);
    return Faculty.create(castDates(req.body));
  });
  await audit(req, 'CREATE_FACULTY', 'Faculty', faculty._id, `Created faculty ${faculty.facultyCode}`);
  return created(res, { message: 'Faculty created', data: faculty });
});

const updateFaculty = asyncHandler(async (req, res) => {
  const faculty = await Faculty.findById(req.params.id);
  if (!faculty) throw new ApiError(404, 'Faculty not found');
  const nextCampus = req.body.campus || faculty.campus;
  const nextDepartment = Object.prototype.hasOwnProperty.call(req.body, 'department') ? req.body.department : faculty.department;
  if (req.body.campus) {
    await assertExists(Campus, req.body.campus, 'Campus');
    if (String(req.body.campus) !== String(faculty.campus)) {
      const [assignedSections, headedDepartments] = await Promise.all([
        Section.exists({ classTeacher: faculty._id, status: 'ACTIVE' }),
        EducationDepartment.exists({ head: faculty._id, status: 'ACTIVE' }),
      ]);
      if (assignedSections || headedDepartments) throw new ApiError(409, 'This faculty member is assigned as a class teacher or department head. Reassign those responsibilities before changing campus.', null, 'FACULTY_ASSIGNMENTS_MUST_BE_REASSIGNED');
    }
  }
  if (req.tenant.type === 'COLLEGE' && !nextDepartment) throw new ApiError(422, 'College faculty must be assigned to an academic department');
  if (nextDepartment) {
    const department = await assertExists(EducationDepartment, nextDepartment, 'Department');
    if (String(department.campus) !== String(nextCampus)) throw new ApiError(422, 'Faculty and department must belong to the same campus');
  }
  if (req.body.employee) await assertExists(Employee, req.body.employee, 'HRMS employee');
  Object.assign(faculty, castDates(req.body));
  await faculty.save();
  await audit(req, 'UPDATE_FACULTY', 'Faculty', faculty._id, `Updated faculty ${faculty.facultyCode}`);
  return ok(res, { message: 'Faculty updated', data: faculty });
});

const updateFacultyStatus = asyncHandler(async (req, res) => {
  const faculty = await Faculty.findById(req.params.id);
  if (!faculty) throw new ApiError(404, 'Faculty not found');
  if (!['ACTIVE', 'INACTIVE', 'ON_LEAVE'].includes(req.body.status)) throw new ApiError(422, 'Invalid faculty status');
  if (req.body.status !== 'ACTIVE' && faculty.status === 'ACTIVE') {
    const [assignedSections, headedDepartments] = await Promise.all([
      Section.exists({ classTeacher: faculty._id, status: 'ACTIVE' }),
      EducationDepartment.exists({ head: faculty._id, status: 'ACTIVE' }),
    ]);
    if (assignedSections || headedDepartments) throw new ApiError(409, 'Reassign this faculty member’s active class-teacher and department-head responsibilities before changing status.', null, 'FACULTY_ASSIGNMENTS_MUST_BE_REASSIGNED');
  }
  faculty.status = req.body.status;
  await faculty.save();
  await audit(req, 'UPDATE_FACULTY_STATUS', 'Faculty', faculty._id, `Changed faculty ${faculty.facultyCode} status to ${faculty.status}`);
  return ok(res, { message: 'Faculty status updated', data: faculty });
});

// School setup ------------------------------------------------------------
const listClasses = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.$or = [{ name: regex }, { code: regex }]; }
  const result = await paginated(SchoolClass, req, filter, ['displayOrder', 'name', 'code', 'status'], { displayOrder: 1, name: 1 });
  return ok(res, { message: 'Classes fetched', ...result });
});

const createClass = asyncHandler(async (req, res) => {
  const schoolClass = await SchoolClass.create(castDates(req.body));
  await audit(req, 'CREATE_SCHOOL_CLASS', 'SchoolClass', schoolClass._id, `Created class ${schoolClass.name}`);
  return created(res, { message: 'Class created', data: schoolClass });
});

const updateClass = asyncHandler(async (req, res) => {
  const schoolClass = await SchoolClass.findById(req.params.id);
  if (!schoolClass) throw new ApiError(404, 'Class not found');
  Object.assign(schoolClass, castDates(req.body));
  await schoolClass.save();
  await audit(req, 'UPDATE_SCHOOL_CLASS', 'SchoolClass', schoolClass._id, `Updated class ${schoolClass.name}`);
  return ok(res, { message: 'Class updated', data: schoolClass });
});

const listSections = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.campus) filter.campus = req.query.campus;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.name = regex; }
  const result = await paginated(Section, req, filter, ['name', 'createdAt', 'status'], { name: 1 }, [
    { path: 'campus', select: 'name code' }, { path: 'academicYear', select: 'name code' },
    { path: 'schoolClass', select: 'name code level' }, { path: 'classTeacher', select: 'firstName lastName facultyCode' },
  ]);
  return ok(res, { message: 'Sections fetched', ...result });
});

const createSection = asyncHandler(async (req, res) => {
  await assertExists(Campus, req.body.campus, 'Campus');
  const academicYear = await assertExists(AcademicYear, req.body.academicYear, 'Academic year', { allowedStatuses: ['PLANNED', 'CURRENT'] });
  if (academicYear.status === 'ARCHIVED' || academicYear.status === 'COMPLETED') throw new ApiError(422, 'Cannot create a section in a completed or archived academic year');
  await assertExists(SchoolClass, req.body.schoolClass, 'Class');
  if (req.body.classTeacher) {
    const teacher = await assertExists(Faculty, req.body.classTeacher, 'Class teacher');
    if (String(teacher.campus) !== String(req.body.campus)) throw new ApiError(422, 'Class teacher must belong to the selected campus');
  }
  const section = await Section.create(castDates(req.body));
  await audit(req, 'CREATE_SECTION', 'Section', section._id, `Created section ${section.name}`);
  return created(res, { message: 'Section created', data: section });
});

const updateSection = asyncHandler(async (req, res) => {
  const section = await Section.findById(req.params.id);
  if (!section) throw new ApiError(404, 'Section not found');
  const nextCampus = req.body.campus || section.campus;
  const nextClassTeacher = Object.prototype.hasOwnProperty.call(req.body, 'classTeacher') ? req.body.classTeacher : section.classTeacher;
  if (req.body.campus) await assertExists(Campus, req.body.campus, 'Campus');
  if (req.body.academicYear) {
    const academicYear = await assertExists(AcademicYear, req.body.academicYear, 'Academic year', { allowedStatuses: ['PLANNED', 'CURRENT'] });
    if (academicYear.status === 'ARCHIVED' || academicYear.status === 'COMPLETED') throw new ApiError(422, 'Cannot move a section to a completed or archived academic year');
  }
  if (req.body.schoolClass) await assertExists(SchoolClass, req.body.schoolClass, 'Class');
  if (nextClassTeacher) {
    const teacher = await assertExists(Faculty, nextClassTeacher, 'Class teacher');
    if (String(teacher.campus) !== String(nextCampus)) throw new ApiError(422, 'Class teacher must belong to the selected campus');
  }
  Object.assign(section, castDates(req.body));
  await section.save();
  await audit(req, 'UPDATE_SECTION', 'Section', section._id, `Updated section ${section.name}`);
  return ok(res, { message: 'Section updated', data: section });
});

// College setup -----------------------------------------------------------
const listEducationDepartments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.campus) filter.campus = req.query.campus;
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.$or = [{ name: regex }, { code: regex }]; }
  const result = await paginated(EducationDepartment, req, filter, ['name', 'code', 'createdAt', 'status'], { name: 1 }, [
    { path: 'campus', select: 'name code' }, { path: 'head', select: 'firstName lastName facultyCode' },
  ]);
  return ok(res, { message: 'Education departments fetched', ...result });
});

const createEducationDepartment = asyncHandler(async (req, res) => {
  await assertExists(Campus, req.body.campus, 'Campus');
  if (req.body.head) {
    const head = await assertExists(Faculty, req.body.head, 'Department head');
    if (String(head.campus) !== String(req.body.campus)) throw new ApiError(422, 'Department head must belong to the selected campus');
  }
  const department = await EducationDepartment.create(castDates(req.body));
  await audit(req, 'CREATE_EDUCATION_DEPARTMENT', 'EducationDepartment', department._id, `Created department ${department.name}`);
  return created(res, { message: 'Department created', data: department });
});

const updateEducationDepartment = asyncHandler(async (req, res) => {
  const department = await EducationDepartment.findById(req.params.id);
  if (!department) throw new ApiError(404, 'Education department not found');
  const nextCampus = req.body.campus || department.campus;
  const nextHead = Object.prototype.hasOwnProperty.call(req.body, 'head') ? req.body.head : department.head;
  if (req.body.campus) {
    await assertExists(Campus, req.body.campus, 'Campus');
    if (String(req.body.campus) !== String(department.campus)) {
      const linkedPrograms = await Program.exists({ department: department._id });
      if (linkedPrograms) throw new ApiError(409, 'This department has programs assigned. Move or reconfigure its programs before changing the department campus.', null, 'DEPARTMENT_PROGRAMS_MUST_BE_REASSIGNED');
    }
  }
  if (nextHead) {
    const head = await assertExists(Faculty, nextHead, 'Department head');
    if (String(head.campus) !== String(nextCampus)) throw new ApiError(422, 'Department head must belong to the selected campus');
  }
  Object.assign(department, castDates(req.body));
  await department.save();
  await audit(req, 'UPDATE_EDUCATION_DEPARTMENT', 'EducationDepartment', department._id, `Updated department ${department.name}`);
  return ok(res, { message: 'Department updated', data: department });
});

const listPrograms = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.campus) filter.campus = req.query.campus;
  if (req.role === 'HOD') {
    if (req.tenant.type !== 'COLLEGE' || !req.faculty?.department) throw new ApiError(403, 'HOD program access requires a linked college department');
    filter.department = req.faculty.department;
  }
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.$or = [{ name: regex }, { code: regex }, { award: regex }]; }
  const result = await paginated(Program, req, filter, ['name', 'code', 'durationSemesters', 'status'], { name: 1 }, [
    { path: 'campus', select: 'name code' }, { path: 'department', select: 'name code' },
  ]);
  return ok(res, { message: 'Programs fetched', ...result });
});

const createProgram = asyncHandler(async (req, res) => {
  await assertExists(Campus, req.body.campus, 'Campus');
  const department = await assertExists(EducationDepartment, req.body.department, 'Department');
  if (String(department.campus) !== String(req.body.campus)) throw new ApiError(422, 'Program and department must belong to the same campus');
  const program = await Program.create(castDates(req.body));
  await audit(req, 'CREATE_PROGRAM', 'Program', program._id, `Created program ${program.name}`);
  return created(res, { message: 'Program created', data: program });
});

const updateProgram = asyncHandler(async (req, res) => {
  const program = await Program.findById(req.params.id);
  if (!program) throw new ApiError(404, 'Program not found');
  const nextCampus = req.body.campus || program.campus;
  const nextDepartment = req.body.department || program.department;
  if (req.body.campus) await assertExists(Campus, req.body.campus, 'Campus');
  if (req.body.durationSemesters != null && Number(req.body.durationSemesters) < Number(program.durationSemesters)) {
    const [higherSubjects, higherEnrollments] = await Promise.all([
      Subject.exists({ program: program._id, semester: { $gt: Number(req.body.durationSemesters) } }),
      Enrollment.exists({ program: program._id, semester: { $gt: Number(req.body.durationSemesters) } }),
    ]);
    if (higherSubjects || higherEnrollments) throw new ApiError(409, 'The reduced program duration would invalidate existing subjects or active enrollments.', null, 'PROGRAM_DURATION_IN_USE');
  }
  if (nextDepartment) {
    const department = await assertExists(EducationDepartment, nextDepartment, 'Department');
    if (String(department.campus) !== String(nextCampus)) throw new ApiError(422, 'Program and department must belong to the same campus');
  }
  Object.assign(program, castDates(req.body));
  await program.save();
  await audit(req, 'UPDATE_PROGRAM', 'Program', program._id, `Updated program ${program.name}`);
  return ok(res, { message: 'Program updated', data: program });
});

const listSubjects = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.role === 'HOD') {
    if (req.tenant.type !== 'COLLEGE' || !req.faculty?.department) throw new ApiError(403, 'HOD subject access requires a linked college department');
    const programIds = await Program.find({ department: req.faculty.department }).distinct('_id');
    filter.program = { $in: programIds };
  }
  if (req.query.search) { const regex = containsRegex(req.query.search); filter.$or = [{ name: regex }, { code: regex }]; }
  if (req.query.program) filter.program = req.query.program;
  if (req.query.schoolClass) filter.schoolClass = req.query.schoolClass;
  if (req.query.semester) filter.semester = Number(req.query.semester);
  const result = await paginated(Subject, req, filter, ['name', 'code', 'semester', 'status'], { name: 1 }, [
    { path: 'program', select: 'name code' }, { path: 'schoolClass', select: 'name code level' },
  ]);
  return ok(res, { message: 'Subjects fetched', ...result });
});

const createSubject = asyncHandler(async (req, res) => {
  if (req.tenant.type === 'SCHOOL') {
    if (!req.body.schoolClass || req.body.program) throw new ApiError(422, 'School subjects must be linked to a school class only');
    await assertExists(SchoolClass, req.body.schoolClass, 'Class');
  } else {
    if (!req.body.program || req.body.schoolClass) throw new ApiError(422, 'College subjects must be linked to a program only');
    const program = await assertExists(Program, req.body.program, 'Program');
    if (Number(req.body.semester) > Number(program.durationSemesters)) throw new ApiError(422, 'Subject semester exceeds the program duration');
  }
  const subject = await Subject.create(castDates(req.body));
  await audit(req, 'CREATE_SUBJECT', 'Subject', subject._id, `Created subject ${subject.name}`);
  return created(res, { message: 'Subject created', data: subject });
});

const updateSubject = asyncHandler(async (req, res) => {
  const subject = await Subject.findById(req.params.id);
  if (!subject) throw new ApiError(404, 'Subject not found');
  const candidate = { ...subject.toObject(), ...castDates(req.body) };
  if (req.tenant.type === 'SCHOOL') {
    if (!candidate.schoolClass || candidate.program) throw new ApiError(422, 'School subjects must be linked to a school class only');
    if (req.body.schoolClass) await assertExists(SchoolClass, req.body.schoolClass, 'Class');
    candidate.semester = null;
  } else {
    if (!candidate.program || candidate.schoolClass) throw new ApiError(422, 'College subjects must be linked to a program only');
    const program = await assertExists(Program, candidate.program, 'Program');
    if (Number(candidate.semester) > Number(program.durationSemesters)) throw new ApiError(422, 'Subject semester exceeds the program duration');
    if (req.body.program) subject.program = req.body.program;
  }
  Object.assign(subject, castDates(req.body));
  await subject.save();
  await audit(req, 'UPDATE_SUBJECT', 'Subject', subject._id, `Updated subject ${subject.name}`);
  return ok(res, { message: 'Subject updated', data: subject });
});

// Enrollments -------------------------------------------------------------
const listEnrollments = asyncHandler(async (req, res) => {
  const filter = { level: req.tenant.type };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.academicYear) filter.academicYear = req.query.academicYear;
  if (req.query.campus) filter.campus = req.query.campus;
  const result = await paginated(Enrollment, req, filter, ['createdAt', 'enrolledOn', 'rollNumber', 'status'], { createdAt: -1 }, [
    { path: 'student', select: 'admissionNo firstName lastName' },
    { path: 'academicYear', select: 'name code' },
    { path: 'campus', select: 'name code' },
    { path: 'class', select: 'name code' }, { path: 'section', select: 'name' },
    { path: 'department', select: 'name code' }, { path: 'program', select: 'name code' },
  ]);
  return ok(res, { message: 'Enrollments fetched', ...result });
});

const createEnrollment = asyncHandler(async (req, res) => {
  const { student: studentId, academicYear: yearId, campus: campusId } = req.body;
  const [student, academicYear, campus] = await Promise.all([
    Student.findById(studentId), AcademicYear.findById(yearId), Campus.findById(campusId),
  ]);
  if (!student || student.status !== 'ACTIVE') throw new ApiError(422, 'Active student not found in this organization');
  if (!academicYear || academicYear.status === 'ARCHIVED' || academicYear.status === 'COMPLETED') throw new ApiError(422, 'Academic year is not open for enrollment');
  if (!campus || campus.status !== 'ACTIVE') throw new ApiError(422, 'Active campus not found in this organization');
  if (String(student.campus) !== String(campus._id)) throw new ApiError(422, 'Student and enrollment campus must match');

  const level = req.tenant.type;
  const payload = { ...req.body, level, enrolledOn: toDate(req.body.enrolledOn || new Date().toISOString().slice(0, 10)) };
  let selectedSection = null;
  if (level === 'SCHOOL') {
    if (!req.body.class || !req.body.section) throw new ApiError(422, 'School enrollment requires class and section');
    const [schoolClass, section] = await Promise.all([SchoolClass.findById(req.body.class), Section.findById(req.body.section)]);
    if (!schoolClass || schoolClass.status !== 'ACTIVE' || !section || section.status !== 'ACTIVE') throw new ApiError(422, 'Active class and section are required');
    if (String(section.schoolClass) !== String(schoolClass._id) || String(section.academicYear) !== String(yearId) || String(section.campus) !== String(campusId)) {
      throw new ApiError(422, 'Selected section does not belong to the chosen class, academic year and campus');
    }
    selectedSection = section;
    payload.department = null; payload.program = null; payload.semester = null;
  } else {
    if (!req.body.program || !req.body.department || !req.body.semester) throw new ApiError(422, 'College enrollment requires department, program and semester');
    const [department, program] = await Promise.all([EducationDepartment.findById(req.body.department), Program.findById(req.body.program)]);
    if (!department || department.status !== 'ACTIVE' || !program || program.status !== 'ACTIVE') throw new ApiError(422, 'Active department and program are required');
    if (String(program.department) !== String(department._id) || String(program.campus) !== String(campusId) || String(department.campus) !== String(campusId)) throw new ApiError(422, 'Selected program, department and campus do not match');
    if (Number(req.body.semester) > Number(program.durationSemesters)) throw new ApiError(422, 'Semester exceeds the program duration');
    payload.class = null; payload.section = null;
  }

  try {
    const enrollment = await withTenantLock(req.tenantId, async () => {
      if (selectedSection) {
        const occupied = await Enrollment.countDocuments({ section: selectedSection._id, status: 'ENROLLED' });
        if (occupied >= selectedSection.capacity) {
          throw new ApiError(409, 'This class section has reached its enrollment capacity.', null, 'SECTION_CAPACITY_REACHED');
        }
      }
      return Enrollment.create(castDates(payload));
    });
    await audit(req, 'CREATE_ENROLLMENT', 'Enrollment', enrollment._id, `Enrolled student ${student.admissionNo} for ${academicYear.name}`);
    return created(res, { message: 'Student enrolled successfully', data: enrollment });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'This student already has an enrollment for the selected academic year or roll number is already used.', null, 'ENROLLMENT_DUPLICATE');
    throw err;
  }
});

const updateEnrollmentStatus = asyncHandler(async (req, res) => {
  const enrollment = await Enrollment.findById(req.params.id);
  if (!enrollment) throw new ApiError(404, 'Enrollment not found');
  if (enrollment.status !== 'ENROLLED' && req.body.status !== enrollment.status) {
    throw new ApiError(409, 'A completed, withdrawn or transferred enrollment cannot be reopened. Create a new academic-year enrollment instead.', null, 'ENROLLMENT_ALREADY_CLOSED');
  }
  enrollment.status = req.body.status;
  await enrollment.save();
  await audit(req, 'UPDATE_ENROLLMENT_STATUS', 'Enrollment', enrollment._id, `Changed enrollment status to ${enrollment.status}`);
  return ok(res, { message: 'Enrollment status updated', data: enrollment });
});

module.exports = {
  getOverview,
  listCampuses, createCampus, updateCampus,
  listAcademicYears, createAcademicYear, updateAcademicYear, setCurrentAcademicYear,
  listStudents, getStudent, createStudent, updateStudent, updateStudentStatus,
  listFaculty, createFaculty, updateFaculty, updateFacultyStatus,
  listClasses, createClass, updateClass, listSections, createSection, updateSection,
  listEducationDepartments, createEducationDepartment, updateEducationDepartment,
  listPrograms, createProgram, updateProgram, listSubjects, createSubject, updateSubject,
  listEnrollments, createEnrollment, updateEnrollmentStatus,
};
