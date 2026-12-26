const { User, Employee, Department, Designation } = require('../models');
const { hashPassword, comparePassword } = require('../utils/password');
const { revokeAllSessions, issueSession } = require('../services/sessionService');
const { uploadBufferToCloudinary } = require('../middleware/upload');
const { getNextUniqueEmployeeCode } = require('../utils/generateId');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const ApiError = require('../utils/ApiError');

async function ensureOwnEmployee(user) {
  if (user.employee?._id) return user.employee._id;

  const existing = await Employee.findOne({ $or: [{ user: user._id }, { email: user.email }] });
  if (existing) {
    if (!existing.user) {
      existing.user = user._id;
      await existing.save();
    }
    await User.findByIdAndUpdate(user._id, { employee: existing._id });
    return existing._id;
  }

  let dept = await Department.findOne({ status: 'active' });
  if (!dept) {
    dept = await Department.create({ name: 'Management', code: 'MGT', status: 'active' });
  }
  let desig = await Designation.findOne({ department: dept._id, status: 'active' });
  if (!desig) {
    desig = await Designation.create({ name: user.role === 'SUPER_ADMIN' ? 'Administrator' : 'Employee', code: 'EMP', department: dept._id, status: 'active' });
  }

  const isDefaultSuperAdmin = user.role === 'SUPER_ADMIN' && user.email === 'admin@hrms.local';
  const emailPrefix = user.email.split('@')[0].replace(/[^a-zA-Z]/g, ' ').trim() || 'User';
  const firstName = isDefaultSuperAdmin ? 'Vaishali' : emailPrefix.split(/\s+/)[0];
  const lastName = isDefaultSuperAdmin ? 'Kaushik' : emailPrefix.split(/\s+/).slice(1).join(' ') || 'User';

  const employeeId = await getNextUniqueEmployeeCode();
  const createdEmp = await Employee.create({
    employeeId,
    firstName,
    lastName,
    displayName: `${firstName} ${lastName}`.trim(),
    email: user.email,
    joiningDate: new Date(),
    confirmationDate: new Date(),
    department: dept._id,
    designation: desig._id,
    employmentType: 'Full-Time',
    status: 'active',
    user: user._id,
  });

  await User.findByIdAndUpdate(user._id, { employee: createdEmp._id });
  return createdEmp._id;
}

// GET /api/profile/me
const getMyProfile = asyncHandler(async (req, res) => {
  const empId = await ensureOwnEmployee(req.user);
  const employee = await Employee.findById(empId)
    .populate('department', 'name code')
    .populate('designation', 'name code')
    .populate('secondaryJobTitle', 'name')
    .populate('manager', 'firstName lastName employeeId')
    .populate('dottedLineManager', 'firstName lastName employeeId')
    .select('+compensation');

  return ok(res, {
    message: 'My profile',
    data: {
      id: req.user._id,
      email: req.user.email,
      role: req.user.role,
      isActive: req.user.isActive,
      lastLoginAt: req.user.lastLoginAt || req.user.updatedAt || null,
      employee,
    },
  });
});

// PUT /api/profile/me
// Only touches the linked Employee's permitted personal/contact fields — never job fields.
const updateMyProfile = asyncHandler(async (req, res) => {
  const empId = await ensureOwnEmployee(req.user);
  const employee = await Employee.findById(empId);
  if (!employee) throw new ApiError(404, 'Employee profile not found');

  if (req.body.gender !== undefined) employee.gender = req.body.gender;
  if (req.body.phone !== undefined) employee.phone = req.body.phone;
  if (req.body.alternatePhone !== undefined) employee.alternatePhone = req.body.alternatePhone;
  if (req.body.personalEmail !== undefined) employee.personalEmail = req.body.personalEmail;
  if (req.body.maritalStatus !== undefined) employee.maritalStatus = req.body.maritalStatus;
  if (req.body.bloodGroup !== undefined) employee.bloodGroup = req.body.bloodGroup;
  if (req.body.address) employee.address = { ...employee.address, ...req.body.address };
  if (req.body.emergencyContact) {
    employee.emergencyContact = { ...employee.emergencyContact, ...req.body.emergencyContact };
  }
  await employee.save();

  await logAction({
    user: req.user,
    action: 'UPDATE_PROFILE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `${employee.firstName} ${employee.lastName} updated their profile`,
    ip: req.ip,
  });

  return ok(res, { message: 'Profile updated successfully', data: employee });
});

// POST /api/profile/link-employee (HR_ADMIN, SUPER_ADMIN)
// Links an unlinked employee record to the currently logged-in HR/Admin account.
const linkMyEmployee = asyncHandler(async (req, res) => {
  const { employeeId } = req.body || {};
  if (!employeeId) throw new ApiError(422, 'Please select an employee record to link');

  const employee = await Employee.findById(employeeId);
  if (!employee) throw new ApiError(404, 'Employee record not found');
  if (employee.user && employee.user.toString() !== req.user._id.toString()) {
    throw new ApiError(409, 'This employee record is already linked to another login');
  }

  await User.findByIdAndUpdate(req.user._id, { employee: employee._id });
  employee.user = req.user._id;
  await employee.save();

  const populated = await Employee.findById(employee._id)
    .populate('department', 'name code')
    .populate('designation', 'name code')
    .populate('manager', 'firstName lastName employeeId')
    .select('+compensation');

  await logAction({
    user: req.user,
    action: 'LINK_PROFILE',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Linked user ${req.user.email} to employee ${employee.employeeId}`,
    ip: req.ip,
  });

  return ok(res, { message: 'Employee profile linked successfully', data: populated });
});

// PUT /api/profile/me/password
const changeMyPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+passwordHash');
  const matches = await comparePassword(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ApiError(400, 'Current password is incorrect');
  }

  user.passwordHash = await hashPassword(newPassword);
  await user.save();

  // Changing the password ends every other session — refresh tokens are
  // revoked and access tokens issued before now stop working. This
  // browser gets a brand-new session so the user isn't logged out of the
  // device they made the change on.
  await revokeAllSessions(req.user, { reason: 'password' });
  const { accessToken } = await issueSession(res, req.user, req);

  await logAction({
    user: req.user,
    action: 'CHANGE_PASSWORD',
    entityType: 'User',
    entityId: user._id,
    description: `${user.email} changed their password`,
    ip: req.ip,
  });

  return ok(res, { message: 'Password changed successfully', data: { accessToken } });
});

// POST /api/profile/me/avatar
const uploadMyAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'No file uploaded. Attach an image under the "avatar" field.');
  }

  const empId = await ensureOwnEmployee(req.user);
  const employee = await Employee.findById(empId);
  if (!employee) throw new ApiError(404, 'Employee profile not found');

  const result = await uploadBufferToCloudinary(req.file.buffer, 'hrms/employees', {
    mimetype: req.file.mimetype,
    req,
  });
  employee.profileImageUrl = result.secure_url;
  await employee.save();

  return ok(res, { message: 'Profile photo updated', data: employee });
});

module.exports = { getMyProfile, updateMyProfile, changeMyPassword, uploadMyAvatar, linkMyEmployee };
