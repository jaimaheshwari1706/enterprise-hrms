const { User } = require('../models');
const { hashPassword, comparePassword } = require('../utils/password');
const { revokeAllSessions, issueSession } = require('../services/sessionService');
const { uploadBufferToCloudinary } = require('../middleware/upload');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const { logAction } = require('../services/auditService');
const ApiError = require('../utils/ApiError');

// GET /api/profile/me
const getMyProfile = asyncHandler(async (req, res) => {
  return ok(res, {
    message: 'My profile',
    data: {
      id: req.user._id,
      email: req.user.email,
      role: req.role,
      employee: req.employee || null,
      faculty: req.faculty || null,
      student: req.student || null,
    },
  });
});

// PUT /api/profile/me
// Only touches the linked Employee's personal fields — never job fields.
const updateMyProfile = asyncHandler(async (req, res) => {
  if (!req.employee) {
    throw new ApiError(403, 'No employee profile is linked to this account');
  }

  const employee = req.employee;
  if (req.body.phone !== undefined) employee.phone = req.body.phone;
  if (req.body.dob !== undefined) employee.dob = req.body.dob || null;
  if (req.body.address) employee.address = { ...employee.address, ...req.body.address };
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
  const { accessToken } = await issueSession(res, req.user, req, { tenant: req.tenant, membership: req.membership });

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
  if (!req.employee) {
    throw new ApiError(403, 'No employee profile is linked to this account');
  }
  if (!req.file) {
    throw new ApiError(400, 'No file uploaded. Attach an image under the "avatar" field.');
  }

  const employee = req.employee;
  const result = await uploadBufferToCloudinary(req.file.buffer, 'hrms/employees');
  employee.profileImageUrl = result.secure_url;
  await employee.save();

  return ok(res, { message: 'Profile photo updated', data: employee });
});

module.exports = { getMyProfile, updateMyProfile, changeMyPassword, uploadMyAvatar };
