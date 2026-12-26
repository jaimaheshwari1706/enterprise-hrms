const crypto = require('crypto');
const { Employee, User, Department, Designation } = require('../models');
const { revokeAllSessions } = require('../services/sessionService');
const { hashToken } = require('../utils/tokens');
const env = require('../config/env');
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
const { formatFlatEmployee } = require('../utils/formateEmployee');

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

// Fields an employee may change on their own profile
const SELF_EDIT_FIELDS = [
  'phone', 'addressLine1', 'city', 'state', 'country', 'zip',
  'emergencyContactName', 'emergencyContactRelationship', 'emergencyContactPhone',
];

const ROLE_PROFILE = {
  SUPER_ADMIN: 'Super Admin',
  HR_ADMIN: 'HR Manager',
  MANAGER: 'Manager',
};

const ALLOWED_PROFILES = {
  SUPER_ADMIN: ['Super Admin', 'HR Manager', 'Manager', 'Standard User'],
  HR_ADMIN: ['HR Manager', 'Manager', 'Standard User'],
  MANAGER: ['Manager', 'Standard User'],
};

function isHR(req) {
  return ['HR_ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
}

function ownEmployeeId(req) {
  return req.user.employee?._id?.toString();
}

// hrsts / adminsts can only narrow access, never go above the login role
function resolveUserProfile(req, p) {
  const hrsts = String(p.hrsts ?? '');
  const adminsts = String(p.adminsts ?? '');
  const { role } = req.user;

  if (!hrsts && !adminsts) return ROLE_PROFILE[role] || 'Standard User';

  let wanted = 'Standard User';
  if (adminsts === '1') wanted = 'Super Admin';
  else if (hrsts === '1') wanted = 'HR Manager';
  else if (adminsts === '2') wanted = 'Manager';

  const allowed = ALLOWED_PROFILES[role] || ['Standard User'];
  if (!allowed.includes(wanted)) throw new ApiError(403, 'Access denied');
  return wanted;
}

// Direct and indirect reports, including self (safe against loops)
async function getTeamIds(rootId) {
  const seen = new Set([rootId]);
  let level = [rootId];
  while (level.length) {
    const ids = await Employee.distinct('_id', { manager: { $in: level } });
    level = ids.map(String).filter((id) => !seen.has(id));
    level.forEach((id) => seen.add(id));
  }
  return [...seen];
}

// ids === null means "everyone"
async function getScope(req, p = {}) {
  const userProfile = resolveUserProfile(req, p);
  const fullScope = ['Super Admin', 'HR Manager'].includes(userProfile);
  const me = ownEmployeeId(req);
  if (fullScope) return { userProfile, fullScope, me, ids: null };

  if (!me) throw new ApiError(403, 'No employee profile linked to this account');
  const ids = userProfile === 'Manager' ? await getTeamIds(me) : [me];
  return { userProfile, fullScope, me, ids };
}

function buildActions(row, fullScope, me) {
  const self = String(row._id) === me;
  const none = { view: 1, edit: 0, delete: 0, makeInActive: 0, makeActive: 0 };
  if (!fullScope) return { ...none, edit: self ? 1 : 0 };
  if (row.isDeleted) return { ...none, restore: 1 };
  return {
    view: 1,
    edit: 1,
    delete: self ? 0 : 1,
    makeInActive: !self && row.status !== 'inactive' ? 1 : 0,
    makeActive: row.status !== 'active' ? 1 : 0,
  };
}

function toRow(row, { userProfile, fullScope, me }) {
  return {
    ...formatFlatEmployee(row, { fullAccess: true, isHrUser: fullScope }),
    userProfile,
    action: buildActions(row, fullScope, me),
  };
}

function parseFilter(raw) {
  if (!raw) return {};
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw) || {};
  } catch {
    throw new ApiError(422, 'Validation failed', ['filter: Invalid JSON']);
  }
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
    // Prevent a 2-hop cycle (A manages B, B manages A).
    if (selfId && mgr.manager && mgr.manager.toString() === selfId) {
      throw new ApiError(422, 'Validation failed', ['manager: This would create a reporting loop']);
    }
  }
}

// GET /api/employees/search?q=
const quickSearch = asyncHandler(async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    return ok(res, { message: 'Search results', data: [] });
  }

  const { ids } = await getScope(req);
  const filter = { isDeleted: { $ne: true }, ...buildSearchFilter(q) };
  if (ids) filter._id = { $in: ids };

  const results = await Employee.find(filter)
    .populate('department', 'name')
    .populate('designation', 'name')
    .limit(8)
    .select('firstName lastName employeeId email profileImageUrl department designation')
    .lean();

  return ok(res, { message: 'Search results', data: results });
});

// GET /api/employees/options
const listEmployeeOptions = asyncHandler(async (req, res) => {
  const { ids } = await getScope(req);
  const filter = { status: 'active', isDeleted: { $ne: true } };
  if (ids) filter._id = { $in: ids };

  const data = await Employee.find(filter)
    .select('firstName lastName employeeId department designation')
    .sort({ firstName: 1, lastName: 1 })
    .lean();

  return ok(res, { message: 'Employee options', data });
});

// GET /api/employees?tab=&page=&limit=&start=&hrsts=&adminsts=&filter=&search=&sorting=
const listEmployees = asyncHandler(async (req, res) => {
  const p = { ...req.query, ...req.body };
  const paging = getPagination(p);
  const { limit } = paging;
  const hasStart = p.start !== undefined && p.start !== '';
  const skip = hasStart ? Math.max(Number(p.start) || 0, 0) : paging.skip;
  const page = hasStart ? Math.floor(skip / limit) + 1 : paging.page;
  const sort = getSort({ ...p, sort: p.sorting || p.sort }, EMPLOYEE_SORT_FIELDS, { createdAt: -1 });
  const { tab } = p;

  const scope = await getScope(req, p);
  if (tab === 'deleted' && !scope.fullScope) throw new ApiError(403, 'Access denied');

  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const today = new Date(`${todayStr}T00:00:00.000Z`);
  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

  const futureDate = [{ joiningDate: { $gte: tomorrow } }, { confirmationDate: { $gte: tomorrow } }];
  const notNotice = { $or: [{ exitDate: null }, { exitDate: { $lt: today } }] };

  // All conditions go in $and, so search never overwrites the tab's $or
  const and = [{ isDeleted: tab === 'deleted' ? true : { $ne: true } }];

  if (tab === 'notice') {
    and.push({ $or: [{ status: 'notice' }, { status: 'active', exitDate: { $gte: today } }] });
  } else if (tab === 'probation') {
    and.push({ status: 'active' }, notNotice, { $or: futureDate });
  } else if (tab === 'on-job') {
    and.push({ status: 'active' }, notNotice, { $nor: futureDate });
  }

  const extra = parseFilter(p.filter);
  for (const key of ['department', 'designation', 'status', 'employmentType', 'shift']) {
    if (key === 'status' && tab) continue;
    const value = extra[key] ?? p[key];
    if (typeof value === 'string' && value) and.push({ [key]: value });
  }

  const search = buildSearchFilter(String(p.search || '').trim());
  if (search) and.push(search);
  if (scope.ids) and.push({ _id: { $in: scope.ids } });

  const filter = { $and: and };
  const query = Employee.find(filter).populate(LIST_POPULATE).sort(sort).skip(skip).limit(limit);
  if (scope.fullScope) query.select('+compensation');

  const [rows, total] = await Promise.all([query, Employee.countDocuments(filter)]);
  const data = rows.map((row) => toRow(row, scope));

  return ok(res, { message: 'Employees fetched', data, pagination: buildPaginationMeta(page, limit, total) });
});

// POST /api/getemployeelist
const getEmployeeList = asyncHandler(async (req, res) => {
  const start = Math.max(Number(req.body.start) || 0, 0);
  const length = Math.min(Math.max(Number(req.body.length) || 10, 1), 100);
  const search = String(req.body.search || '').trim();

  const scope = await getScope(req, req.body);
  const filter = { status: 'active', isDeleted: { $ne: true }, ...(buildSearchFilter(search) || {}) };
  if (scope.ids) filter._id = { $in: scope.ids };

  const query = Employee.find(filter).populate(LIST_POPULATE).sort({ firstName: 1 }).skip(start).limit(length);
  if (scope.fullScope) query.select('+compensation');

  const rows = await query;
  return res.json(rows.map((row) => toRow(row, scope)));
});

// GET /api/employees/:id
const getEmployee = asyncHandler(async (req, res) => {
  const { ids, fullScope } = await getScope(req, req.query);
  if (ids && !ids.includes(req.params.id)) throw new ApiError(403, 'Access denied');

  const query = Employee.findById(req.params.id).populate(LIST_POPULATE);
  if (fullScope) query.select('+compensation');
  const employee = await query;
  if (!employee) throw new ApiError(404, 'Employee not found');

  return ok(res, { message: 'Employee fetched', data: employee });
});

// GET /api/getemployeecode  or  GET /api/employees/next-code
const getNextEmployeeCode = asyncHandler(async (req, res) => {
  const code = await peekNextEmployeeCode();
  return ok(res, { message: 'Next employee code generated', data: { code, employeeCode: code } });
});

// POST /api/employees  (HR_ADMIN, SUPER_ADMIN)
const createEmployee = asyncHandler(async (req, res) => {
  // Map frontend field names to model field names
  const { role: sentRole, dateOfBirth, reportingManager, ...employeeData } = req.body;
  if (dateOfBirth) employeeData.dob = dateOfBirth;
  if (reportingManager) employeeData.manager = reportingManager;
  const role = { Employee: 'EMPLOYEE', Manager: 'MANAGER', 'HR Admin': 'HR_ADMIN' }[employeeData.loginRole] || sentRole;

  if (!employeeData.manager) employeeData.manager = null;
  if (!employeeData.dob) employeeData.dob = null;

  const now = new Date();
  if (!employeeData.joiningDate) employeeData.joiningDate = now;
  if (!employeeData.confirmationDate) employeeData.confirmationDate = now;
  if (!employeeData.shift) employeeData.shift = 'Trial Shift';

  const [emailTakenByEmployee, emailTakenByUser] = await Promise.all([
    Employee.exists({ email: employeeData.email }),
    User.exists({ email: employeeData.email }),
  ]);
  if (emailTakenByEmployee || emailTakenByUser) {
    throw new ApiError(409, 'An account with this email already exists', null, 'DUPLICATE');
  }

  await assertJobReferences(employeeData);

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

  const populated = await employee.populate(LIST_POPULATE);
  await getRedisClient().del('dashboard:hr');
  const data = formatFlatEmployee(populated, { isHrUser: true });
  return created(res, { message: 'Employee created successfully', data: [data] });
});

// PUT /api/employees/:id  (HR: any employee, others: own contact details only)
const updateEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id).select('+compensation');
  if (!employee) throw new ApiError(404, 'Employee not found');

  if (!isHR(req)) {
    if (employee._id.toString() !== ownEmployeeId(req)) {
      throw new ApiError(403, 'You can only update your own profile');
    }
    for (const key of SELF_EDIT_FIELDS) {
      if (req.body[key] !== undefined) employee[key] = req.body[key];
    }
    await employee.save();
    await logAction({
      user: req.user,
      action: 'UPDATE_EMPLOYEE',
      entityType: 'Employee',
      entityId: employee._id,
      description: `Updated own profile (${employee.employeeId})`,
      ip: req.ip,
    });
    const own = await employee.populate(LIST_POPULATE);
    return ok(res, {
      message: 'Profile updated successfully',
      data: [formatFlatEmployee(own, { fullAccess: true, isHrUser: false })],
    });
  }

  const body = { ...req.body };
  if (body.dateOfBirth !== undefined) body.dob = body.dateOfBirth;
  if (body.reportingManager !== undefined) body.manager = body.reportingManager;
  if (body.manager === '') body.manager = null;
  if (body.dob === '') body.dob = null;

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
  body.department = body.department || String(employee.department);
  body.designation = body.designation || String(employee.designation);

  await assertJobReferences(body, employee._id.toString());

  Object.assign(employee, body);
  await employee.save();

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

  const populated = await employee.populate(LIST_POPULATE);
  await getRedisClient().del('dashboard:hr');
  const data = formatFlatEmployee(populated, { isHrUser: true });
  return ok(res, { message: 'Employee updated successfully', data: [data] });
});

// PATCH /api/employees/:id/status  (HR_ADMIN, SUPER_ADMIN)
const updateEmployeeStatus = asyncHandler(async (req, res) => {
  const { status, exitDate } = req.body;

  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  if (employee._id.toString() === ownEmployeeId(req) && status === 'inactive') {
    throw new ApiError(400, 'You cannot deactivate your own account');
  }

  employee.status = status;
  if (status === 'inactive' || status === 'notice') {
    if (exitDate) {
      const exit = startOfDay(`${exitDate}T00:00:00Z`, 'UTC');
      if (exit < startOfDay(employee.joiningDate, 'UTC')) {
        throw new ApiError(400, 'Exit date cannot be before the joining date');
      }
      employee.exitDate = exit;
    } else if (status === 'inactive' && !employee.exitDate) {
      employee.exitDate = startOfDay();
    }
  } else {
    employee.exitDate = null;
  }
  await employee.save();

  if (employee.user) {
    await User.findByIdAndUpdate(employee.user, { isActive: status !== 'inactive' });
    if (status === 'inactive') {
      await revokeAllSessions(employee.user, { reason: 'admin' });
    }
  }

  const statusActionMap = {
    active: 'ACTIVATE_EMPLOYEE',
    inactive: 'DEACTIVATE_EMPLOYEE',
    notice: 'NOTICE_EMPLOYEE',
  };
  const statusVerbMap = {
    active: 'Activated',
    inactive: 'Deactivated',
    notice: 'Moved to notice period',
  };

  await logAction({
    user: req.user,
    action: statusActionMap[status] || 'UPDATE_EMPLOYEE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `${statusVerbMap[status] || 'Updated'} employee ${employee.firstName} ${employee.lastName}`,
    ip: req.ip,
  });

  await getRedisClient().del('dashboard:hr');
  const populated = await employee.populate(LIST_POPULATE);
  return ok(res, {
    message: `Employee ${status === 'active' ? 'activated' : status === 'notice' ? 'marked on notice period' : 'deactivated'} successfully`,
    data: formatFlatEmployee(populated, { isHrUser: isHR(req) }),
  });
});

// DELETE /api/employees/:id  (HR_ADMIN, SUPER_ADMIN), soft delete
const deleteEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  if (employee._id.toString() === ownEmployeeId(req)) {
    throw new ApiError(400, 'You cannot delete your own account');
  }

  employee.isDeleted = true;
  employee.deletedAt = new Date();
  employee.status = 'inactive';
  await employee.save();

  if (employee.user) {
    await User.findByIdAndUpdate(employee.user, { isActive: false });
    await revokeAllSessions(employee.user, { reason: 'admin' });
  }

  await logAction({
    user: req.user,
    action: 'DELETE_EMPLOYEE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Deleted employee ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    ip: req.ip,
  });

  await getRedisClient().del('dashboard:hr');
  return ok(res, { message: 'Employee moved to Deleted', data: { id: employee._id.toString() } });
});

// PATCH /api/employees/:id/restore  (HR_ADMIN, SUPER_ADMIN)
const restoreEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  employee.isDeleted = false;
  employee.deletedAt = null;
  employee.status = 'active';
  employee.exitDate = null;
  await employee.save();

  if (employee.user) {
    await User.findByIdAndUpdate(employee.user, { isActive: true });
  }

  await logAction({
    user: req.user,
    action: 'RESTORE_EMPLOYEE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Restored employee ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    ip: req.ip,
  });

  await getRedisClient().del('dashboard:hr');
  const populated = await employee.populate(LIST_POPULATE);
  return ok(res, {
    message: 'Employee restored successfully',
    data: formatFlatEmployee(populated, { isHrUser: isHR(req) }),
  });
});

// POST /api/employees/:id/profile-image  (HR or the employee themselves)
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

const getEmployeeStats = async (req, res, next) => {
  try {
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const today = new Date(`${todayStr}T00:00:00.000Z`);
    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    const notDeleted = { isDeleted: { $ne: true } };
    const noticeQuery = {
      ...notDeleted,
      $or: [{ status: 'notice' }, { status: 'active', exitDate: { $gte: today } }],
    };
    const futureDate = [{ joiningDate: { $gte: tomorrow } }, { confirmationDate: { $gte: tomorrow } }];
    const notNotice = { $or: [{ exitDate: null }, { exitDate: { $lt: today } }] };

    const [total, onJob, onProbation, onNotice] = await Promise.all([
      Employee.countDocuments(notDeleted),
      Employee.countDocuments({ ...notDeleted, status: 'active', $and: [notNotice, { $nor: futureDate }] }),
      Employee.countDocuments({ ...notDeleted, status: 'active', $and: [notNotice, { $or: futureDate }] }),
      Employee.countDocuments(noticeQuery),
    ]);

    res.json({ success: true, data: { total, onJob, onProbation, onNotice } });
  } catch (err) {
    next(err);
  }
};

const getEmployeeCharts = async (req, res, next) => {
  try {
    const list = await Employee.find({ isDeleted: { $ne: true } }).populate('department', 'name').lean();
    const now = new Date();
    const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const today = new Date(`${todayStr}T00:00:00.000Z`);
    const departments = {};
    const experience = [0, 0, 0, 0];
    const status = { 'On Job': 0, 'On Notice': 0, Resigned: 0, Absconded: 0, Terminated: 0, Probation: 0, Inactive: 0 };

    for (const e of list) {
      if (e.status === 'inactive') {
        status[status[e.exitType] !== undefined ? e.exitType : 'Inactive']++;
        continue;
      }
      if (e.status === 'notice' || (e.exitDate && new Date(e.exitDate) >= today)) {
        status['On Notice']++;
      } else if (new Date(e.joiningDate) > now || new Date(e.confirmationDate) > now) {
        status.Probation++;
      } else if (e.status === 'active') {
        status['On Job']++;
      }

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

// POST /api/employees/:id/reset-password  (HR_ADMIN, SUPER_ADMIN)
const resetEmployeePassword = asyncHandler(async (req, res) => {
  const { mode, password } = req.body;
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (!employee.user) throw new ApiError(404, 'No login account linked to this employee');

  const user = await User.findById(employee.user).select('+passwordHash');
  if (!user) throw new ApiError(404, 'Linked user account not found');

  if (mode === 'force') {
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.passwordHash = await hashPassword(generateTempPassword());
    user.passwordResetToken = hashToken(rawToken);
    user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    await revokeAllSessions(user._id, { reason: 'admin' });

    const link = `${env.clientUrl}/reset-password?token=${rawToken}`;
    await logAction({
      user: req.user,
      action: 'FORCE_RESET_PASSWORD',
      entityType: 'Employee',
      entityId: employee._id,
      description: `Forced password reset for ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
      ip: req.ip,
    });

    return ok(res, { message: 'Password reset link generated', data: { link } });
  }

  user.passwordHash = await hashPassword(password);
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  await user.save();
  await revokeAllSessions(user._id, { reason: 'admin' });

  await logAction({
    user: req.user,
    action: 'RESET_EMPLOYEE_PASSWORD',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Reset password for ${employee.firstName} ${employee.lastName} (${employee.employeeId})`,
    ip: req.ip,
  });

  return ok(res, { message: 'Password reset successfully' });
});

module.exports = {
  listEmployees,
  listEmployeeOptions,
  getEmployeeList,
  quickSearch,
  getEmployee,
  createEmployee,
  updateEmployee,
  updateEmployeeStatus,
  deleteEmployee,
  restoreEmployee,
  uploadProfileImage,
  getNextEmployeeCode,
  getEmployeeStats,
  getEmployeeCharts,
  resetEmployeePassword,
}; 