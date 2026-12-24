const { Employee, User, Department, Designation } = require('../models');
const { revokeAllSessions } = require('../services/sessionService');
const getRedisClient = require('../config/redis');
const { startOfDay } = require('../utils/dateHelpers');
const { getNextUniqueEmployeeCode, peekNextEmployeeCode } = require('../utils/generateId');
const { generateTempPassword } = require('../utils/tempPassword');
const { hashPassword } = require('../utils/password');
const { uploadBufferToCloudinary } = require('../middleware/upload');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const { getPagination, buildPaginationMeta, getSort } = require('../utils/pagination');
const { containsRegex } = require('../utils/regex');
const { logAction } = require('../services/auditService');
const { sendEmployeeWelcomeEmail } = require('../services/emailService');
const { EMPLOYEE_SORT_FIELDS } = require('../validations/employee.validation');
const logger = require('../utils/logger');
const ApiError = require('../utils/ApiError');

const POPULATE_FIELDS = [
  { path: 'department', select: 'name code' },
  { path: 'designation', select: 'name code' },
  { path: 'manager', select: 'firstName lastName employeeId' },
];

// Extra references needed by the list
const LIST_POPULATE = [
  ...POPULATE_FIELDS,
  { path: 'secondaryJobTitle', select: 'name' },
  { path: 'dottedLineManager', select: 'firstName lastName' },
];

// What a colleague may see about another employee: the company directory.
// Personal fields (DOB, home address, phone, manager chain) are reserved
// for HR, the person's own manager, and the person themselves.
const DIRECTORY_FIELDS =
  'employeeId firstName lastName email phone shift department designation employmentType status profileImageUrl joiningDate confirmationDate createdAt';

function isHR(req) {
  return ['HR_ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
}

function ownEmployeeId(req) {
  return req.user.employee?._id?.toString();
}

// Full record for HR, the direct manager, or the employee themselves;
// directory view for everyone else.
function canSeeFullRecord(req, employee) {
  if (isHR(req)) return true;
  const me = ownEmployeeId(req);
  if (!me) return false;
  if (employee._id.toString() === me) return true;
  const managerId = employee.manager?._id?.toString() || employee.manager?.toString();
  return req.user.role === 'MANAGER' && managerId === me;
}

function toDateOnly(d) {
  if (!d) return '-';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getEmployeeStatusInfo(doc) {
  if (doc.status === 'inactive') {
    return { employeeStatus: 'Inactive', employeeStatusId: 0 };
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const doj = toDateOnly(doc.joiningDate);
  const docDate = toDateOnly(doc.confirmationDate);
  if ((doj !== '-' && doj > today) || (docDate !== '-' && docDate > today)) {
    return { employeeStatus: 'On Probation', employeeStatusId: 4 };
  }
  return { employeeStatus: 'On Job', employeeStatusId: 5 };
}

function formatFlatEmployee(employee, { fullAccess = true, isHrUser = false } = {}) {
  const doc = typeof employee.toObject === 'function' ? employee.toObject({ virtuals: true }) : employee;
  const idStr = doc._id ? doc._id.toString() : '';
  const name = `${doc.firstName || ''} ${doc.lastName || ''}`.trim();
  const { employeeStatus, employeeStatusId } = getEmployeeStatusInfo(doc);

  const deptId = doc.department?._id ? doc.department._id.toString() : doc.department ? String(doc.department) : '';
  const deptName = doc.department?.name || '-';
  const deptCode = doc.department?.code || '-';

  const desigId = doc.designation?._id ? doc.designation._id.toString() : doc.designation ? String(doc.designation) : '';
  const desigName = doc.designation?.name || '-';
  const desigCode = doc.designation?.code || '-';

  const secTitleId = doc.secondaryJobTitle?._id
    ? doc.secondaryJobTitle._id.toString()
    : doc.secondaryJobTitle
      ? String(doc.secondaryJobTitle)
      : '';
  const secTitleName = doc.secondaryJobTitle?.name || '-';

  const mgrId = doc.manager?._id ? doc.manager._id.toString() : doc.manager ? String(doc.manager) : '';
  const mgrName = doc.manager?.firstName
    ? `${doc.manager.firstName} ${doc.manager.lastName || ''}`.trim()
    : '-';

  const dottedId = doc.dottedLineManager?._id
    ? doc.dottedLineManager._id.toString()
    : doc.dottedLineManager
      ? String(doc.dottedLineManager)
      : '';
  const dottedName = doc.dottedLineManager?.firstName
    ? `${doc.dottedLineManager.firstName} ${doc.dottedLineManager.lastName || ''}`.trim()
    : '-';

  const imageName = doc.profileImageUrl && doc.profileImageUrl.trim() ? doc.profileImageUrl.trim() : '-';
  const doj = toDateOnly(doc.joiningDate);
  const docDate = toDateOnly(doc.confirmationDate);
  const dol = toDateOnly(doc.exitDate);
  const dob = toDateOnly(doc.dob);
  const active = doc.status === 'active';

  const base = {
    id: idStr,
    _id: idStr,
    employeeStatusId,
    employeeStatus,
    status: doc.status,
    employeeCode: doc.employeeId || '',
    employeeId: doc.employeeId || '',
    name,
    firstName: doc.firstName || '',
    middleName: doc.middleName || '',
    lastName: doc.lastName || '',
    displayName: doc.displayName || '',
    doj,
    doc: docDate,
    dol,
    joiningDate: doj === '-' ? '' : doj,
    confirmationDate: docDate === '-' ? '' : docDate,
    exitDate: dol === '-' ? '' : dol,
    email: doc.email || '-',
    imageName,
    profileImageUrl: doc.profileImageUrl || '',
    department: deptId,
    departmentName: deptName,
    departmentCode: deptCode,
    designation: desigId,
    designationName: desigName,
    designationCode: desigCode,
    shift: doc.shift || '-',
    shiftName: doc.shift || '-',
    employmentType: doc.workerType || doc.employmentType || '-',
    createdAt: doc.createdAt,
  };

  if (!fullAccess) {
    return base;
  }

  const statutory = doc.compensation?.statutory
    ? Object.entries(doc.compensation.statutory)
        .filter(([, v]) => v)
        .map(([k]) => k.toUpperCase())
        .join(', ')
    : '-';

  return {
    ...base,
    dob,
    mobile: doc.phone || '-',
    phone: doc.phone || '',
    gender: doc.gender || '-',
    secondaryJobTitle: secTitleId,
    secondaryJobTitleName: secTitleName,
    workerType: doc.workerType || '-',
    timeType: doc.timeType || '-',
    probationPolicy: doc.probationPolicy || '-',
    noticePeriod: doc.noticePeriod || '-',
    legalEntity: doc.legalEntity || '-',
    businessUnit: doc.businessUnit || '-',
    location: doc.location || '-',
    costCenter: doc.costCenter || '-',
    reportingToId: mgrId,
    reportingTo: mgrName,
    dottedLineManagerId: dottedId,
    dottedLineManager: dottedName,
    workMode: doc.workMode || '-',
    userProfile: doc.loginRole || 'Standard User',
    loginRole: doc.loginRole || '-',
    inviteToLogin: doc.inviteToLogin ?? false,
    onboardingFlow: doc.onboardingFlow || '-',
    leavePlan: doc.leavePlan || '-',
    weeklyOff: Array.isArray(doc.weeklyOff) && doc.weeklyOff.length ? doc.weeklyOff.join(', ') : '-',
    holidayList: doc.holidayList || '-',
    attendanceCaptureScheme: doc.attendanceCaptureScheme || '-',
    attendancePenalisationPolicy: doc.attendancePenalisationPolicy || '-',
    attendanceNumber: doc.attendanceNumber || '-',
    expensePolicy: doc.expensePolicy || '-',
    overtimePolicy: doc.overtimePolicy || '-',
    addressLine1: doc.address?.line1 || '-',
    city: doc.address?.city || '-',
    state: doc.address?.state || '-',
    country: doc.address?.country || '-',
    zip: doc.address?.zip || '-',
    emergencyContactName: doc.emergencyContact?.name || '-',
    emergencyContactRelationship: doc.emergencyContact?.relationship || '-',
    emergencyContactPhone: doc.emergencyContact?.phone || '-',
    ...(isHrUser
      ? {
          payGroup: doc.compensation?.payGroup || '-',
          salaryStructure: doc.compensation?.salaryStructure || '-',
          annualSalary: doc.compensation?.annualSalary ?? '-',
          payBand: doc.compensation?.payBand || '-',
          payGrade: doc.compensation?.payGrade || '-',
          statutory: statutory || '-',
        }
      : {}),
    updatedAt: doc.updatedAt,
    action: {
      view: 1,
      edit: isHrUser ? 1 : 0,
      delete: 0,
      makeInActive: isHrUser && active ? 1 : 0,
      makeActive: isHrUser && !active ? 1 : 0,
    },
  };
}

function toDirectoryView(employee) {
  return formatFlatEmployee(employee, { fullAccess: false, isHrUser: false });
}

function buildSearchFilter(search) {
  if (!search) return null;
  const regex = containsRegex(search);
  return { $or: [{ firstName: regex }, { lastName: regex }, { employeeId: regex }, { email: regex }] };
}

async function getOrCreateTrialJobRefs() {
  let dept = await Department.findOne({ name: 'Trial Department' });
  if (!dept) {
    dept = await Department.create({
      name: 'Trial Department',
      code: 'TRL',
      status: 'active',
      description: 'Default trial department',
    });
  }
  let desig = await Designation.findOne({ name: 'Trial Designation', department: dept._id });
  if (!desig) {
    desig = await Designation.create({
      name: 'Trial Designation',
      code: 'TRLDES',
      department: dept._id,
      status: 'active',
    });
  }
  return { dept, desig };
}

// Ensures department/designation exist, the designation belongs to the
// department, and the manager (if any) exists and isn't the employee.
async function assertJobReferences(jobData, selfId = null) {
  let { department, designation, manager } = jobData;
  if (!department || !designation) {
    const { dept: trialDept, desig: trialDesig } = await getOrCreateTrialJobRefs();
    if (!department) jobData.department = trialDept._id;
    if (!designation) jobData.designation = trialDesig._id;
    return;
  }
  const [dept, desig] = await Promise.all([
    Department.findById(department).select('_id status').lean(),
    Designation.findById(designation).select('_id department status').lean(),
  ]);
  if (!dept) {
    const { dept: trialDept, desig: trialDesig } = await getOrCreateTrialJobRefs();
    jobData.department = trialDept._id;
    jobData.designation = trialDesig._id;
    return;
  }
  if (!desig) {
    const { desig: trialDesig } = await getOrCreateTrialJobRefs();
    jobData.designation = trialDesig._id;
    return;
  }
  if (desig.department.toString() !== department.toString()) {
    throw new ApiError(422, 'Validation failed', ['designation: Designation does not belong to the selected department']);
  }
  if (manager) {
    if (selfId && manager === selfId) {
      throw new ApiError(422, 'Validation failed', ['manager: An employee cannot be their own manager']);
    }
    const mgr = await Employee.findById(manager).select('_id manager').lean();
    if (!mgr) throw new ApiError(422, 'Validation failed', ['manager: Manager not found']);
    // Prevent a 2-hop cycle (A manages B, B manages A). Deeper cycles are
    // theoretically possible but need deliberate effort; keep this cheap.
    if (selfId && mgr.manager && mgr.manager.toString() === selfId) {
      throw new ApiError(422, 'Validation failed', ['manager: This would create a reporting loop']);
    }
  }
}

// GET /api/employees/search?q=  — compact results for the navbar global search
const quickSearch = asyncHandler(async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    return ok(res, { message: 'Search results', data: [] });
  }

  const filter = buildSearchFilter(q);

  // A MANAGER's quick search is scoped to their own team, same as the main list.
  if (req.user.role === 'MANAGER') {
    if (!req.user.employee) throw new ApiError(403, 'No employee profile linked to this account');
    filter.manager = req.user.employee._id;
  }

  const results = await Employee.find(filter)
    .populate('department', 'name')
    .populate('designation', 'name')
    .limit(8)
    .select('firstName lastName employeeId email profileImageUrl department designation')
    .lean();

  return ok(res, { message: 'Search results', data: results });
});

// GET /api/employees/options — lightweight, unpaginated list for dropdowns
// (manager picker, attendance/payroll filters). Only active employees, only
// the fields a picker needs. Scoped to the team for MANAGER.
const listEmployeeOptions = asyncHandler(async (req, res) => {
  const filter = { status: 'active' };
  if (req.user.role === 'MANAGER') {
    if (!req.user.employee) throw new ApiError(403, 'No employee profile linked to this account');
    filter.manager = req.user.employee._id;
  }

  const data = await Employee.find(filter)
    .select('firstName lastName employeeId department designation')
    .sort({ firstName: 1, lastName: 1 })
    .lean();

  return ok(res, { message: 'Employee options', data });
});

// GET /api/employees?page=&limit=&sort=&search=&department=&designation=&status=
const listEmployees = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const sort = getSort(req.query, EMPLOYEE_SORT_FIELDS, { createdAt: -1 });
  const { search, department, designation, status, employmentType } = req.query;

  const filter = {};
  if (department) filter.department = department;
  if (designation) filter.designation = designation;
  if (status) filter.status = status;
  if (employmentType) filter.employmentType = employmentType;

  // A regex search (rather than the $text index) is used here so partial
  // matches work too — e.g. typing "jo" should find "John". $text only
  // matches whole words, which feels broken in a live-search input.
  Object.assign(filter, buildSearchFilter(search) || {});

  // A MANAGER only ever sees their own direct reports — enforced here,
  // not just hidden in the UI, per the RBAC matrix.
  if (req.user.role === 'MANAGER') {
    if (!req.user.employee) throw new ApiError(403, 'No employee profile linked to this account');
    filter.manager = req.user.employee._id;
  }

  const fullAccess = isHR(req) || req.user.role === 'MANAGER';

  // Not .lean(): the response has always carried the `id`/`fullName`
  // virtuals (toJSON virtuals are on), and lean would silently drop them.
  const query = Employee.find(filter).populate(LIST_POPULATE).sort(sort).skip(skip).limit(limit);
  if (!fullAccess) query.select(DIRECTORY_FIELDS);
  if (isHR(req)) query.select('+compensation');

  // const [rows, total] = await Promise.all([query, Employee.countDocuments(filter)]);

  const [rows, total] = await Promise.all([query, Employee.countDocuments(filter)]);
  const data = rows.map((row) => formatFlatEmployee(row, { fullAccess, isHrUser: isHR(req) }));

  return ok(res, { message: 'Employees fetched', data, pagination: buildPaginationMeta(page, limit, total) });
});

// POST /api/getemployeelist
const getEmployeeList = asyncHandler(async (req, res) => {
  const start = Math.max(Number(req.body.start) || 0, 0);
  const length = Math.min(Math.max(Number(req.body.length) || 10, 1), 100);
  const search = String(req.body.search || '').trim();

  const filter = { status: 'active', ...(buildSearchFilter(search) || {}) };
  if (req.user.role === 'MANAGER') {
    if (!req.user.employee) throw new ApiError(403, 'No employee profile linked to this account');
    filter.manager = req.user.employee._id;
  }

  const fullAccess = isHR(req) || req.user.role === 'MANAGER';
  const query = Employee.find(filter).populate(LIST_POPULATE).sort({ firstName: 1 }).skip(start).limit(length);
  if (!fullAccess) query.select(DIRECTORY_FIELDS);
  if (isHR(req)) query.select('+compensation');

  const rows = await query;
  return res.json(rows.map((row) => formatFlatEmployee(row, { fullAccess, isHrUser: isHR(req) })));
});

// GET /api/employees/:id
const getEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id).populate(POPULATE_FIELDS);
  if (!employee) throw new ApiError(404, 'Employee not found');

  // A MANAGER may only view their own direct reports or themselves in full.
  // Everyone else gets the directory view (name, role, department...).
  if (canSeeFullRecord(req, employee)) {
    return ok(res, { message: 'Employee fetched', data: employee });
  }

  return ok(res, { message: 'Employee fetched', data: toDirectoryView(employee) });
});

// GET /api/getemployeecode  or  GET /api/employees/next-code
const getNextEmployeeCode = asyncHandler(async (req, res) => {
  const code = await peekNextEmployeeCode();
  return ok(res, { message: 'Next employee code generated', data: { code, employeeCode: code } });
});

// POST /api/employees  (HR_ADMIN, SUPER_ADMIN)
// Creates the Employee HR record AND a linked User login with a temporary
// password, then emails the credentials (or logs them to the console when
// EMAIL_ENABLED=false).
const createEmployee = asyncHandler(async (req, res) => {
  // Frontend ke names ko model ke names se match karta hai
  const { role: sentRole, dateOfBirth, reportingManager, ...employeeData } = req.body;
  if (dateOfBirth) employeeData.dob = dateOfBirth;
  if (reportingManager) employeeData.manager = reportingManager;
  const role = { Employee: 'EMPLOYEE', Manager: 'MANAGER', 'HR Admin': 'HR_ADMIN' }[employeeData.loginRole] || sentRole;

  if (!employeeData.manager) employeeData.manager = null;
  if (!employeeData.dob) employeeData.dob = null;

  // Set date of joining and date of confirmation to current date if not provided
  const now = new Date();
  if (!employeeData.joiningDate) employeeData.joiningDate = now;
  if (!employeeData.confirmationDate) employeeData.confirmationDate = now;
  if (!employeeData.shift) employeeData.shift = 'Trial Shift';

  // Pre-flight uniqueness on both collections so we never leave an Employee
  // row behind because the login couldn't be provisioned.
  const [emailTakenByEmployee, emailTakenByUser] = await Promise.all([
    Employee.exists({ email: employeeData.email }),
    User.exists({ email: employeeData.email }),
  ]);
  if (emailTakenByEmployee || emailTakenByUser) {
    throw new ApiError(409, 'An account with this email already exists', null, 'DUPLICATE');
  }

  await assertJobReferences(employeeData);

  // Ensure unique employeeId (never reuse an assigned code)
  let employeeId = employeeData.employeeId;
  if (!employeeId || (await Employee.exists({ employeeId }))) {
    employeeId = await getNextUniqueEmployeeCode();
  }
  const employee = await Employee.create({ ...employeeData, employeeId });

  const tempPassword = generateTempPassword();
  let user;
  try {
    user = await User.create({
      email: employee.email,
      passwordHash: await hashPassword(tempPassword),
      role: role || 'EMPLOYEE',
      employee: employee._id,
    });
  } catch (err) {
    // Compensate: the HR record without a login is worse than no record.
    await Employee.deleteOne({ _id: employee._id });
    throw err;
  }

  employee.user = user._id;
  await employee.save();

  try {
    await sendEmployeeWelcomeEmail(employee.email, tempPassword);
  } catch (err) {
    logger.error('Welcome email failed to send', { employeeId: employee.employeeId, error: err, requestId: req.id });
  }

  await logAction({
    user: req.user,
    action: 'CREATE_EMPLOYEE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Created employee ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    ip: req.ip,
  });

  const populated = await employee.populate(POPULATE_FIELDS);
  await getRedisClient().del('dashboard:hr');
  return created(res, { message: 'Employee created successfully', data: populated });
});

// PUT /api/employees/:id  (HR_ADMIN, SUPER_ADMIN)
const updateEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  const body = { ...req.body };
  if (!body.manager) body.manager = null;
  if (!body.dob) body.dob = null;
  if (body.exitDate === '' || body.exitDate === undefined) delete body.exitDate;
  else if (body.exitDate === null) body.exitDate = null;
  else body.exitDate = startOfDay(`${body.exitDate}T00:00:00Z`, 'UTC');

  const emailChanged = body.email && body.email !== employee.email;
  if (emailChanged) {
    const [emailTakenByEmployee, emailTakenByUser] = await Promise.all([
      Employee.exists({ email: body.email, _id: { $ne: employee._id } }),
      User.exists({ email: body.email, _id: { $ne: employee.user } }),
    ]);
    if (emailTakenByEmployee || emailTakenByUser) {
      throw new ApiError(409, 'An account with this email already exists', null, 'DUPLICATE');
    }
  }

  await assertJobReferences(body, employee._id.toString());

  Object.assign(employee, body);
  await employee.save();

  // Keep the linked login's email in sync so the employee can still log in
  // with their (now-updated) work email.
  if (emailChanged && employee.user) {
    await User.findByIdAndUpdate(employee.user, { email: employee.email });
  }

  await logAction({
    user: req.user,
    action: 'UPDATE_EMPLOYEE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Updated employee ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    ip: req.ip,
  });

  const populated = await employee.populate(POPULATE_FIELDS);
  await getRedisClient().del('dashboard:hr');
  return ok(res, { message: 'Employee updated successfully', data: populated });
});

// PATCH /api/employees/:id/status  (HR_ADMIN, SUPER_ADMIN)
// Activating/deactivating an employee also flips their login access —
// a deactivated employee shouldn't still be able to sign in, and any
// sessions they have open are revoked.
const updateEmployeeStatus = asyncHandler(async (req, res) => {
  const { status, exitDate } = req.body;

  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  if (employee._id.toString() === ownEmployeeId(req) && status === 'inactive') {
    throw new ApiError(400, 'You cannot deactivate your own account');
  }

  employee.status = status;
  if (status === 'inactive') {
    // Record the last working day so the final month's payroll can be
    // pro-rated; keep an existing exit date unless HR supplies a new one.
    const exit = exitDate ? startOfDay(`${exitDate}T00:00:00Z`, 'UTC') : employee.exitDate || startOfDay();
    if (exit < startOfDay(employee.joiningDate, 'UTC')) {
      throw new ApiError(400, 'Exit date cannot be before the joining date');
    }
    employee.exitDate = exit;
  } else {
    employee.exitDate = null;
  }
  await employee.save();

  if (employee.user) {
    await User.findByIdAndUpdate(employee.user, { isActive: status === 'active' });
    if (status === 'inactive') {
      await revokeAllSessions(employee.user, { reason: 'admin' });
    }
  }

  await logAction({
    user: req.user,
    action: status === 'active' ? 'ACTIVATE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `${status === 'active' ? 'Activated' : 'Deactivated'} employee ${employee.firstName} ${employee.lastName}`,
    ip: req.ip,
  });

  await getRedisClient().del('dashboard:hr');
  return ok(res, {
    message: `Employee ${status === 'active' ? 'activated' : 'deactivated'} successfully`,
    data: employee,
  });
});

// POST /api/employees/:id/profile-image  (HR_ADMIN, SUPER_ADMIN, or the employee themselves)
const uploadProfileImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'No file uploaded. Attach an image under the "profileImage" field.');
  }

  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  const isSelf = employee._id.toString() === ownEmployeeId(req);
  if (!isSelf && !isHR(req)) {
    throw new ApiError(403, 'You do not have permission to update this profile image');
  }

  const result = await uploadBufferToCloudinary(req.file.buffer, 'hrms/employees', {
    mimetype: req.file.mimetype,
    req,
  });
  employee.profileImageUrl = result.secure_url;
  await employee.save();

  return ok(res, { message: 'Profile image updated successfully', data: employee });
});

// ---------------------------------------------------------------------------------

const getEmployeeStats = async (req, res, next) => {
  try {
    // Today's date in India; joining dates are assumed to be saved as UTC midnight
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    const futureDate = [
      { joiningDate: { $gte: tomorrow } },
      { confirmationDate: { $gte: tomorrow } },
    ];

    const [total, onJob, onProbation, onNotice] = await Promise.all([
      Employee.countDocuments({}),
      Employee.countDocuments({ status: 'active', $nor: futureDate }),
      Employee.countDocuments({ status: { $ne: 'inactive' }, $or: futureDate }),
      Employee.countDocuments({ status: 'inactive' }),
    ]);

    res.json({ success: true, data: { total, onJob, onProbation, onNotice } });
  } catch (err) {
    next(err);
  }
};

const getEmployeeCharts = async (req, res, next) => {
  try {
    const list = await Employee.find({}).populate('department', 'name').lean();
    const now = new Date();
    const departments = {};
    const experience = [0, 0, 0, 0];
    const status = { 'On Job': 0, Resigned: 0, Absconded: 0, Terminated: 0, Probation: 0, Inactive: 0 };

    for (const e of list) {
      if (e.status === 'inactive') {
        status[status[e.exitType] !== undefined ? e.exitType : 'Inactive']++;
        continue;
      }
      if (new Date(e.joiningDate) > now || new Date(e.confirmationDate) > now) status.Probation++;
      else if (e.status === 'active') status['On Job']++;

      const name = e.department?.name || 'General';
      departments[name] = (departments[name] || 0) + 1;

      const yrs = e.joiningDate ? (now - new Date(e.joiningDate)) / (365 * 86400000) : 0;
      experience[Math.min(3, Math.max(0, Math.floor(yrs)))]++;
    }

    const active = list.filter((e) => e.status !== 'inactive');
    const month = (d) => (d ? new Date(d).toISOString().slice(0, 7) : '');
    const inMonth = (field, key) =>
      list.filter((e) => month(e[field]) === key && new Date(e[field]) <= now).length;
    const countBy = (field) => Object.entries(active.reduce((acc, e) => {
      const name = e[field] || 'Not set';
      acc[name] = (acc[name] || 0) + 1;
      return acc;
    }, {})).map(([name, value]) => ({ name, value }));

    const trend = [5, 4, 3, 2, 1, 0].map((ago) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - ago, 1));
      return {
        month: d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }),
        joining: inMonth('joiningDate', month(d)),
        exit: inMonth('lastWorkingDate', month(d)),
      };
    });

    const soon = new Date(now.getTime() + 30 * 86400000);
    const joined = active.filter((e) => e.joiningDate && new Date(e.joiningDate) <= now);
    const years = joined.reduce((sum, e) => sum + (now - new Date(e.joiningDate)) / (365 * 86400000), 0);
    const summary = {
      newJoiners: inMonth('joiningDate', month(now)),
      exits: inMonth('lastWorkingDate', month(now)),
      confirmationDue: active.filter((e) => new Date(e.confirmationDate) > now && new Date(e.confirmationDate) <= soon).length,
      avgExperience: joined.length ? Number((years / joined.length).toFixed(1)) : 0,
    };

    res.json({
      success: true,
      data: {
        total: list.length,
        departments: Object.entries(departments).map(([name, count]) => ({ name, count })),
        experience: ['Below 1 Year', '1-2 Years', '2-3 Years', 'Above 3 Years']
          .map((tenure, i) => ({ tenure, count: experience[i] })),
        status: Object.entries(status).map(([name, value]) => ({ name, value })),
        gender: countBy('gender'),
        employmentType: countBy('employmentType'),
        trend,
        summary,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listEmployees,
  listEmployeeOptions,
  getEmployeeList,
  quickSearch,
  getEmployee,
  createEmployee,
  updateEmployee,
  updateEmployeeStatus,
  uploadProfileImage,
  getNextEmployeeCode,
  getEmployeeStats,
  getEmployeeCharts,
};