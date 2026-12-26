const {
  SelfServiceRequest,
  Employee,
  Attendance,
  LeaveRequest,
  LeaveType,
  Approval,
  Organization,
  Shift,
  PerformanceReview,
} = require('../models');
const { startOfDay, endOfDay, startOfYear } = require('../utils/dateHelpers');
const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/apiResponse');
const ApiError = require('../utils/ApiError');
const { logAction } = require('../services/auditService');

const ALLOWED_TYPES = ['Profile', 'Attendance', 'Document', 'Expense', 'Review', 'Asset', 'Resignation'];

function getRangeBounds(range, from, to) {
  const now = new Date();
  const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const todayStart = startOfDay(`${todayStr}T00:00:00Z`, 'UTC');
  const todayEnd = endOfDay(`${todayStr}T00:00:00Z`, 'UTC');

  if (range === 'today') {
    return { start: todayStart, end: todayEnd };
  }
  if (range === 'week') {
    const d = new Date(todayStart);
    const day = d.getUTCDay();
    const diff = day === 0 ? 6 : day - 1;
    d.setUTCDate(d.getUTCDate() - diff);
    return { start: d, end: todayEnd };
  }
  if (range === 'custom' && from && to) {
    return {
      start: startOfDay(`${from}T00:00:00Z`, 'UTC'),
      end: endOfDay(`${to}T00:00:00Z`, 'UTC'),
    };
  }
  // Default: this month
  const monthStart = new Date(Date.UTC(todayStart.getUTCFullYear(), todayStart.getUTCMonth(), 1));
  return { start: monthStart, end: todayEnd };
}

function parseShiftHours(shiftDoc) {
  if (!shiftDoc?.startTime || !shiftDoc?.endTime) {
    return { start: '—', end: '—', standardHours: 9 };
  }
  return { start: shiftDoc.startTime, end: shiftDoc.endTime, standardHours: 9 };
}

// GET /api/self-service/requests?type=
const listMyRequests = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id };
  if (req.query.type && ALLOWED_TYPES.includes(req.query.type)) {
    filter.type = req.query.type;
  }
  const rows = await SelfServiceRequest.find(filter)
    .populate('employee', 'firstName lastName employeeId')
    .populate('reviewedBy', 'email role')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  return ok(res, { message: 'Self-service requests fetched', data: rows });
});

// GET /api/self-service/approvals (HR_ADMIN, SUPER_ADMIN, MANAGER - Admin Inbox)
const listAllRequests = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.type && ALLOWED_TYPES.includes(req.query.type)) filter.type = req.query.type;

  const rows = await SelfServiceRequest.find(filter)
    .populate('user', 'email role')
    .populate('employee', 'firstName lastName employeeId department')
    .populate('reviewedBy', 'email role')
    .sort({ createdAt: -1 })
    .limit(150)
    .lean();

  return ok(res, { message: 'Approval requests fetched', data: rows });
});

// POST /api/self-service/requests
const createRequest = asyncHandler(async (req, res) => {
  const { type, title, details = {} } = req.body || {};
  if (!ALLOWED_TYPES.includes(type)) {
    throw new ApiError(422, 'Invalid request type');
  }
  if (!title || !String(title).trim()) {
    throw new ApiError(422, 'Request summary is required');
  }

  if (type === 'Expense') {
    const amt = Number(details.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new ApiError(422, 'Expense amount must be greater than 0');
    }
  }

  const doc = await SelfServiceRequest.create({
    user: req.user._id,
    employee: req.user.employee?._id || null,
    type,
    title: String(title).trim().slice(0, 200),
    details,
  });

  return created(res, { message: 'Request submitted for approval', data: doc });
});

// PATCH /api/self-service/requests/:id/cancel
const cancelMyRequest = asyncHandler(async (req, res) => {
  const doc = await SelfServiceRequest.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Request not found');
  if (doc.user.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'You can only cancel your own requests');
  }
  if (doc.status !== 'Pending') {
    throw new ApiError(400, `Cannot cancel a request that is already ${doc.status}`);
  }
  doc.status = 'Cancelled';
  await doc.save();
  return ok(res, { message: 'Request cancelled', data: doc });
});

// PATCH /api/self-service/requests/:id/decide (HR_ADMIN, SUPER_ADMIN, MANAGER)
const decideRequest = asyncHandler(async (req, res) => {
  const { status, note = '' } = req.body || {};
  if (!['Approved', 'Rejected'].includes(status)) {
    throw new ApiError(422, 'Status must be Approved or Rejected');
  }
  if (status === 'Rejected' && !String(note).trim()) {
    throw new ApiError(422, 'Please provide a comment before rejecting');
  }

  const doc = await SelfServiceRequest.findById(req.params.id);
  if (!doc) throw new ApiError(404, 'Request not found');
  if (doc.status !== 'Pending') {
    throw new ApiError(400, `Request is already ${doc.status}`);
  }
  if (doc.user.toString() === req.user._id.toString()) {
    throw new ApiError(403, 'Another approver is needed for your own request');
  }

  doc.status = status;
  doc.reviewNote = String(note || '').trim().slice(0, 500);
  doc.reviewedBy = req.user._id;
  doc.reviewedAt = new Date();
  await doc.save();

  if (status === 'Approved' && doc.employee) {
    if (doc.type === 'Profile' && doc.details?.phone) {
      await Employee.findByIdAndUpdate(doc.employee, { phone: String(doc.details.phone).trim() });
    }
    if (doc.type === 'Resignation' && doc.details?.lastWorkingDay) {
      await Employee.findByIdAndUpdate(doc.employee, {
        status: 'notice',
        exitDate: new Date(`${doc.details.lastWorkingDay}T00:00:00.000Z`),
      });
    }
  }

  await logAction({
    user: req.user,
    action: `SELF_SERVICE_${status.toUpperCase()}`,
    entityType: 'SelfServiceRequest',
    entityId: doc._id,
    description: `${status} ${doc.type} request: ${doc.title}`,
    ip: req.ip,
  });

  return ok(res, { message: `Request ${status.toLowerCase()}`, data: doc });
});

// GET /api/self-service/attendance-dashboard?range=month&from=&to=
const getAttendanceDashboard = asyncHandler(async (req, res) => {
  if (!req.user.employee) {
    return ok(res, {
      message: 'No employee profile linked',
      data: { hasProfile: false, summary: null, records: [], shiftInfo: null, weeklyOffHolidayWork: [] },
    });
  }

  const emp = await Employee.findById(req.user.employee._id).lean();
  const { start, end } = getRangeBounds(req.query.range || 'month', req.query.from, req.query.to);

  const [records, org, shiftDoc] = await Promise.all([
    Attendance.find({
      employee: emp._id,
      date: { $gte: start, $lte: end },
    })
      .sort({ date: -1 })
      .lean(),
    Organization.findOne().select('holidays workingDays').lean(),
    emp.shift ? Shift.findOne({ name: emp.shift }).lean() : null,
  ]);

  const weeklyOffDays = Array.isArray(emp.weeklyOff) && emp.weeklyOff.length ? emp.weeklyOff : ['Sun'];
  const holidayMap = new Map();
  for (const h of org?.holidays || []) {
    if (h.date) {
      const key = new Date(h.date).toISOString().slice(0, 10);
      holidayMap.set(key, h.name || 'Holiday');
    }
  }

  const shiftTimes = parseShiftHours(shiftDoc);
  const shiftInfo = {
    shiftName: emp.shift || shiftDoc?.name || '—',
    startTime: shiftTimes.start,
    endTime: shiftTimes.end,
    breakTime: shiftDoc?.breakTime || '—',
    weeklyOff: weeklyOffDays.join(', '),
    effectiveDate: emp.joiningDate || null,
  };

  let presentDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let lateArrivals = 0;
  let earlyDepartures = 0;
  let overtimeHours = 0;
  let undertimeHours = 0;
  const weeklyOffHolidayWork = [];

  const formattedRecords = records.map((r) => {
    const dt = new Date(r.date);
    const dateKey = dt.toISOString().slice(0, 10);
    const dayName = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const hrs = Number(r.workingHours || 0);
    const ot = hrs > shiftTimes.standardHours ? Number((hrs - shiftTimes.standardHours).toFixed(2)) : 0;
    const ut = hrs > 0 && hrs < shiftTimes.standardHours && r.checkOut ? Number((shiftTimes.standardHours - hrs).toFixed(2)) : 0;

    if (r.status === 'Present') presentDays += 1;
    else if (r.status === 'HalfDay') halfDays += 1;
    else if (r.status === 'Absent') absentDays += 1;

    overtimeHours += ot;
    undertimeHours += ut;

    const isWeeklyOff = weeklyOffDays.includes(dayName);
    const holidayName = holidayMap.get(dateKey);
    if ((isWeeklyOff || holidayName) && (r.checkIn || hrs > 0)) {
      weeklyOffHolidayWork.push({
        _id: r._id,
        date: dateKey,
        day: dayName,
        kind: holidayName ? `Holiday (${holidayName})` : 'Weekly Off',
        workingHours: hrs,
        source: r.source || '—',
        overtimeHours: ot,
        status: r.status,
      });
    }

    return {
      _id: r._id,
      date: dateKey,
      day: dayName,
      shiftName: shiftInfo.shiftName,
      shiftStartTime: shiftInfo.startTime,
      shiftEndTime: shiftInfo.endTime,
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      workingHours: hrs,
      breakDuration: shiftDoc?.breakTime || '—',
      overtime: ot,
      undertime: ut,
      status: r.status,
      source: r.source || '—',
      remarks: r.remarks || holidayName || (isWeeklyOff ? 'Weekly Off' : '—'),
    };
  });

  // Count weekly offs & holidays in selected range
  let weeklyOffsCount = 0;
  let holidaysCount = 0;
  let totalWorkingDays = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = cursor.toISOString().slice(0, 10);
    const dayName = cursor.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    if (holidayMap.has(key)) holidaysCount += 1;
    else if (weeklyOffDays.includes(dayName)) weeklyOffsCount += 1;
    else totalWorkingDays += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return ok(res, {
    message: 'Attendance dashboard',
    data: {
      hasProfile: true,
      summary: {
        totalWorkingDays,
        presentDays,
        absentDays,
        halfDays,
        lateArrivals,
        earlyDepartures,
        weeklyOffs: weeklyOffsCount,
        holidays: holidaysCount,
        overtimeHours: Number(overtimeHours.toFixed(2)),
        undertimeHours: Number(undertimeHours.toFixed(2)),
      },
      records: formattedRecords,
      shiftInfo,
      weeklyOffHolidayWork,
    },
  });
});

// GET /api/self-service/leave-dashboard
const getLeaveDashboard = asyncHandler(async (req, res) => {
  if (!req.user.employee) {
    return ok(res, {
      message: 'No employee profile linked',
      data: { hasProfile: false, balances: [], requests: [] },
    });
  }

  const empId = req.user.employee._id;
  const [leaveTypes, requests] = await Promise.all([
    LeaveType.find().sort({ name: 1 }).lean(),
    LeaveRequest.find({ employee: empId })
      .populate('leaveType', 'name code')
      .populate('approver', 'firstName lastName employeeId')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const yearStart = startOfYear();
  const balances = leaveTypes.map((lt) => {
    const thisYear = requests.filter(
      (r) =>
        r.leaveType?._id?.toString() === lt._id.toString() &&
        new Date(r.startDate) >= yearStart
    );
    const used = thisYear
      .filter((r) => r.status === 'Approved')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const pending = thisYear
      .filter((r) => r.status === 'Pending')
      .reduce((sum, r) => sum + Number(r.days || 0), 0);
    const allocated = Number(lt.maxDaysPerYear || 0);
    return {
      _id: lt._id,
      name: lt.name,
      code: lt.code || '',
      allocated,
      used,
      pending,
      available: Math.max(0, allocated - used - pending),
      carryForward: 0,
    };
  });

  const requestIds = requests.map((r) => r._id);
  const approvals = await Approval.find({ requestType: 'LEAVE', requestId: { $in: requestIds } })
    .populate({
      path: 'approver',
      select: 'firstName lastName employeeId designation',
      populate: { path: 'designation', select: 'name' },
    })
    .sort({ createdAt: 1 })
    .lean();

  const approvalByReq = new Map();
  for (const ap of approvals) {
    const k = ap.requestId.toString();
    if (!approvalByReq.has(k)) approvalByReq.set(k, []);
    approvalByReq.get(k).push({
      _id: ap._id,
      level: approvalByReq.get(k).length + 1,
      approverName: ap.approver ? `${ap.approver.firstName} ${ap.approver.lastName}`.trim() : 'HR / Admin',
      approverDesignation: ap.approver?.designation?.name || 'Approver',
      approverRole: ap.approver ? 'Manager' : 'HR / Admin',
      actionTaken: ap.status,
      actionDate: ap.actionDate || ap.updatedAt,
      comments: ap.comment || '',
    });
  }

  const enrichedRequests = requests.map((r) => ({
    ...r,
    timeline: approvalByReq.get(r._id.toString()) || [],
  }));

  return ok(res, {
    message: 'Leave dashboard',
    data: { hasProfile: true, balances, requests: enrichedRequests },
  });
});

// GET /api/self-service/performance
const getPerformanceDashboard = asyncHandler(async (req, res) => {
  if (!req.user.employee) {
    return ok(res, {
      message: 'No employee profile linked',
      data: { hasProfile: false, current: null, history: [], selfReviews: [] },
    });
  }

  const [reviews, selfReviews] = await Promise.all([
    PerformanceReview.find({ employee: req.user.employee._id })
      .populate('feedbacks.reviewer', 'firstName lastName')
      .sort({ isCurrent: -1, createdAt: -1 })
      .lean(),
    SelfServiceRequest.find({ user: req.user._id, type: 'Review' })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const current = reviews.find((r) => r.isCurrent) || reviews[0] || null;
  const history = reviews.filter((r) => !current || r._id.toString() !== current._id.toString());

  return ok(res, {
    message: 'Performance dashboard',
    data: { hasProfile: true, current, history, selfReviews },
  });
});

// GET /api/self-service/my-approvals — Personal approval history of the logged-in user ONLY
const getMyApprovalHistory = asyncHandler(async (req, res) => {
  const empId = req.user.employee?._id || null;

  const [ssRequests, leaveRequests] = await Promise.all([
    SelfServiceRequest.find({ user: req.user._id })
      .populate('reviewedBy', 'email role')
      .sort({ createdAt: -1 })
      .lean(),
    empId
      ? LeaveRequest.find({ employee: empId })
          .populate('leaveType', 'name')
          .populate('approver', 'firstName lastName')
          .sort({ createdAt: -1 })
          .lean()
      : [],
  ]);

  const leaveIds = leaveRequests.map((l) => l._id);
  const leaveApprovals = leaveIds.length
    ? await Approval.find({ requestType: 'LEAVE', requestId: { $in: leaveIds } })
        .populate('approver', 'firstName lastName')
        .sort({ createdAt: 1 })
        .lean()
    : [];

  const apMap = new Map();
  for (const ap of leaveApprovals) {
    const k = ap.requestId.toString();
    if (!apMap.has(k)) apMap.set(k, []);
    apMap.get(k).push(ap);
  }

  const leaveItems = leaveRequests.map((l) => {
    const aps = apMap.get(l._id.toString()) || [];
    const lastAp = aps[aps.length - 1];
    return {
      _id: l._id,
      requestId: `LV-${l._id.toString().slice(-6).toUpperCase()}`,
      requestType: 'Leave Request',
      summary: `${l.leaveType?.name || 'Leave'} (${l.days}d): ${l.reason}`,
      submittedDate: l.createdAt,
      approverName: lastAp?.approver
        ? `${lastAp.approver.firstName} ${lastAp.approver.lastName}`.trim()
        : l.approver
          ? `${l.approver.firstName} ${l.approver.lastName}`.trim()
          : 'HR / Manager',
      approverRole: lastAp?.approver ? 'Manager' : 'HR / Admin',
      approvalLevel: aps.length || 1,
      actionTaken: l.status,
      actionDate: lastAp?.actionDate || l.updatedAt,
      comments: lastAp?.comment || l.approverComment || '',
      finalStatus: l.status,
      timeline: [
        { step: 'Submitted by Employee', date: l.createdAt, status: 'Completed', note: l.reason },
        ...(aps.length
          ? aps.map((a, idx) => ({
              step: `Level ${idx + 1} (${a.approver ? `${a.approver.firstName} ${a.approver.lastName}` : 'HR / Admin'})`,
              date: a.actionDate || a.updatedAt,
              status: a.status,
              note: a.comment || '',
            }))
          : [{ step: 'Pending Review', date: null, status: l.status, note: '' }]),
      ],
    };
  });

  const ssItems = ssRequests.map((r) => ({
    _id: r._id,
    requestId: `SR-${r._id.toString().slice(-6).toUpperCase()}`,
    requestType:
      r.type === 'Attendance'
        ? 'Attendance Regularization'
        : r.type === 'Expense'
          ? 'Expense Claim'
          : `${r.type} Request`,
    summary: r.title,
    submittedDate: r.createdAt,
    approverName: r.reviewedBy?.email || 'HR / Manager',
    approverRole: r.reviewedBy?.role || 'HR / Manager',
    approvalLevel: 1,
    actionTaken: r.status,
    actionDate: r.reviewedAt || (r.status !== 'Pending' ? r.updatedAt : null),
    comments: r.reviewNote || '',
    finalStatus: r.status,
    timeline: [
      { step: 'Submitted by Employee', date: r.createdAt, status: 'Completed', note: r.title },
      {
        step: r.reviewedBy ? `Reviewed by ${r.reviewedBy.email}` : 'HR / Manager Review',
        date: r.reviewedAt || null,
        status: r.status,
        note: r.reviewNote || '',
      },
    ],
  }));

  const combined = [...leaveItems, ...ssItems].sort(
    (a, b) => new Date(b.submittedDate) - new Date(a.submittedDate)
  );

  return ok(res, { message: 'Personal approval history', data: combined });
});

module.exports = {
  listMyRequests,
  listAllRequests,
  createRequest,
  cancelMyRequest,
  decideRequest,
  getAttendanceDashboard,
  getLeaveDashboard,
  getPerformanceDashboard,
  getMyApprovalHistory,
};
